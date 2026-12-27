import Fastify, { type FastifyRequest } from "fastify";
import { describe, expect, it } from "vitest";
import { afterReply, MOST_QUEUED, nowOrAfter, runAfterReplies } from "./after-reply.ts";

/** An app whose one route leaves `work` for after its answer, once `ready`. */
function app(work: () => Promise<void>, ready: Promise<void> = Promise.resolve(), closeWaitMs?: number) {
  const lines: string[] = [];
  const instance = Fastify({ logger: { stream: { write: (line: string) => lines.push(line) } } });
  runAfterReplies(instance, closeWaitMs);
  instance.get("/", async (request, reply) => {
    await ready;
    afterReply(request, work);
    return reply.send({ answered: true });
  });
  return { instance, lines };
}

describe("afterReply", () => {
  it("runs the work once the answer is sent, which never waits for it", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const did: string[] = [];
    const { instance } = app(async () => {
      did.push("started");
      await held;
      did.push("ended");
    });
    const answer = await instance.inject("/");
    expect(answer.json()).toEqual({ answered: true });
    await new Promise((resolve) => setImmediate(resolve));
    expect(did).toEqual(["started"]);
    const settled = instance.settled().then(() => did.push("settled"));
    release();
    await settled;
    expect(did).toEqual(["started", "ended", "settled"]);
  });

  it("logs a failure by its kind alone, and the answer stands", async () => {
    const { instance, lines } = app(() => Promise.reject(new Error("a buyer's words")));
    expect((await instance.inject("/")).statusCode).toBe(200);
    await instance.settled();
    const failed = lines.map((line) => JSON.parse(line) as Record<string, unknown>).filter((line) => line["event"]);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ event: "unexpected_failure", msg: "failed" });
    expect(lines.join("")).not.toContain("a buyer's words");
  });

  it("runs one piece at a time, and drops those past what may wait", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let [running, most, ended] = [0, 0, 0];
    const { instance, lines } = app(async () => {
      running += 1;
      most = Math.max(most, running);
      await held;
      running -= 1;
      ended += 1;
    });
    // The first runs, MOST_QUEUED wait, and three are dropped.
    await instance.inject("/");
    for (let sent = 0; sent < MOST_QUEUED + 3; sent += 1) await instance.inject("/");
    release();
    await instance.settled();
    expect([most, ended]).toEqual([1, MOST_QUEUED + 1]);
    expect(lines.filter((line) => line.includes("AfterReplyDropped"))).toHaveLength(3);
    await instance.inject("/");
    await instance.settled();
    expect(ended).toBe(MOST_QUEUED + 2);
  });

  it("runs once a connection dropped before its answer, the handler still running", async () => {
    let ended = 0;
    let answer = () => {};
    const answering = new Promise<void>((resolve) => (answer = resolve));
    const { instance } = app(() => {
      ended += 1;
      return Promise.resolve();
    }, answering);
    const caller = new AbortController();
    const url = await instance.listen({ port: 0, host: "127.0.0.1" });
    const asked = fetch(url, { signal: caller.signal }).catch(() => "dropped");
    await new Promise((resolve) => setTimeout(resolve, 50));
    caller.abort();
    expect(await asked).toBe("dropped");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ended).toBe(0);
    answer();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await instance.settled();
    expect(ended).toBe(1);
    await instance.close();
  });

  it("is waited for by the app's close", async () => {
    let ended = false;
    const { instance } = app(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      ended = true;
    });
    await instance.inject("/");
    await instance.close();
    expect(ended).toBe(true);
  });

  it("is waited for no longer than the server may, and what it leaves is said in the log", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { instance, lines } = app(() => held, undefined, 20);
    for (let sent = 0; sent < 3; sent += 1) await instance.inject("/");
    await instance.close();
    // The first was running; the two behind it never did.
    expect(lines.filter((line) => line.includes("AfterReplyDropped"))).toHaveLength(2);
    release();
  });
});

describe("nowOrAfter", () => {
  /** A failure of the database's, by its code. */
  const stopped = (code: string) => Object.assign(new Error("stopped"), { name: "PostgresError", code });
  /** Work that fails with each of `failures` in turn, then is done; and how often it was tried and done. */
  const failing = (...failures: readonly Error[]) => {
    const tally = { tried: 0, done: 0 };
    const work = () => {
      const failure = failures[tally.tried];
      tally.tried += 1;
      if (failure !== undefined) return Promise.reject(failure);
      tally.done += 1;
      return Promise.resolve();
    };
    return { tally, work };
  };
  /** An app whose one route does `work` now or after its answer, then leaves `behind`. */
  const trying = (work: () => Promise<void>, behind?: () => Promise<void>) => {
    const lines: string[] = [];
    const instance = Fastify({ logger: { stream: { write: (line: string) => lines.push(line) } } });
    runAfterReplies(instance);
    instance.get("/", async (request: FastifyRequest, reply) => {
      await nowOrAfter(request, work);
      if (behind !== undefined) afterReply(request, behind);
      return reply.send({ answered: true });
    });
    return { instance, failures: () => lines.filter((line) => line.includes("unexpected_failure")) };
  };

  it("does the work before the answer, once, when nothing stops it", async () => {
    const { tally, work } = failing();
    const { instance } = trying(work);
    expect((await instance.inject("/")).statusCode).toBe(200);
    expect(tally).toEqual({ tried: 1, done: 1 });
    await instance.settled();
    expect(tally.tried).toBe(1);
  });

  it("does what the database stopped after the answer, once, letting what waits behind it through between two tries", async () => {
    const cut = Object.assign(new Error("cut"), { code: "CONNECTION_CLOSED" });
    const { tally, work } = failing(stopped("55P03"), stopped("57014"), cut);
    const triedBefore: number[] = [];
    const { instance, failures } = trying(work, () => {
      triedBefore.push(tally.tried);
      return Promise.resolve();
    });
    expect((await instance.inject("/")).statusCode).toBe(200);
    expect(tally.done).toBe(0);
    await instance.settled();
    expect(tally).toEqual({ tried: 4, done: 1 });
    expect(triedBefore).toEqual([2]);
    expect(failures()).toEqual([]);
  });

  it("gives up after its last try, and says so in the log", async () => {
    const { tally, work } = failing(...Array.from({ length: 9 }, () => stopped("55P03")));
    const { instance, failures } = trying(work);
    expect((await instance.inject("/")).statusCode).toBe(200);
    await instance.settled();
    expect(tally).toEqual({ tried: 4, done: 0 });
    expect(failures()).toHaveLength(1);
  });

  it("throws what trying again can't mend, and never tries it again", async () => {
    for (const failure of [new Error("a fault"), stopped("23505")]) {
      const { tally, work } = failing(failure);
      const { instance } = trying(work);
      expect((await instance.inject("/")).statusCode).toBe(500);
      await instance.settled();
      expect(tally).toEqual({ tried: 1, done: 0 });
    }
  });
});
