// Work an answer leaves for after it's sent (docs/plans/stage-2a-studio-ai.md section 4): a count for
// Studio's measures, which must neither delay an answer nor add to what the time it takes tells about what
// it named (T7); or a model call's charge, when the database couldn't take it before (`nowOrAfter`). A handler
// or a hook leaves it with `afterReply`; it's queued once the answer has gone out whole or its connection has
// dropped, and run one piece at a time in the whole server, so that it never holds more than one of the
// database's connections, however many requests came at once. A count is tried once, a charge a few times: a
// failure is logged by its kind alone (T13) and loses that work, never the answer; so does a piece left when
// MOST_QUEUED wait. The server's close waits for what is queued (`settled`, which the tests wait on too), for
// CLOSE_WAIT_MS at most, and logs each piece it leaves.

import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from "fastify";
import { databaseFailure } from "./db/failures.ts";
import { errorKind } from "./health.ts";

declare module "fastify" {
  interface FastifyInstance {
    /** Resolves once no work left for after an answer is still queued or running. */
    settled(): Promise<void>;
  }
}

type Work = () => Promise<void>;
/** What each request leaves, until its connection is done with it: from then on, work is queued as it comes. */
const LEFT = new WeakMap<FastifyRequest, (work: Work) => void>();

/** The most pieces that wait at once; one more is dropped. */
export const MOST_QUEUED = 200;
/** How long the server's close waits for the queue: well within the time Fly gives a machine to stop. */
const CLOSE_WAIT_MS = 5_000;

/** Leaves `work` to run once this request's answer is sent. */
export function afterReply(request: FastifyRequest, work: Work): void {
  LEFT.get(request)?.(work);
}

/** How many times more a charge is tried after the reply: each waits as long as the first for what stopped it. */
const MORE_TRIES = 3;

/**
 * Does now what must be written although its request failed: a model call's charge (ADR-061). When the database stops
 * it or can't be reached, it's left for after the answer, behind what already waits, and tried `tries` times more: so
 * `work` must be safe to do twice. Any other failure is thrown.
 */
export async function nowOrAfter(request: FastifyRequest, work: Work, tries = MORE_TRIES): Promise<void> {
  try {
    await work();
  } catch (error) {
    const failure = databaseFailure(error);
    if (tries === 0 || (failure !== "unavailable" && failure !== "too_slow")) throw error;
    afterReply(request, () => nowOrAfter(request, work, tries - 1));
  }
}

/** Runs, for every request `app` answers, the work left for after its answer. */
export function runAfterReplies(app: FastifyInstance, closeWaitMs = CLOSE_WAIT_MS): void {
  const queue: { readonly work: Work; readonly log: FastifyBaseLogger }[] = [];
  let running: Promise<void> | undefined;
  const run = async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      try {
        await next.work();
      } catch (error) {
        next.log.error({ event: "unexpected_failure", kind: errorKind(error) }, "failed");
      }
    }
    running = undefined;
  };
  const dropped = (log: FastifyBaseLogger) => {
    log.warn({ event: "unexpected_failure", kind: "AfterReplyDropped" }, "failed");
  };
  const add = (work: Work, log: FastifyBaseLogger) => {
    if (queue.length >= MOST_QUEUED) {
      dropped(log);
      return;
    }
    queue.push({ work, log });
    running ??= run();
  };
  const settled = async () => {
    // A response closes, and hands over its work, before the event loop's next turn.
    await new Promise((resolve) => setImmediate(resolve));
    while (running !== undefined) await running;
  };
  app.decorate("settled", settled);
  app.addHook("onRequest", (request, reply, done) => {
    const left: Work[] = [];
    LEFT.set(request, (work) => left.push(work));
    // `close` comes after an answer sent whole, and also when the connection drops first, which Fastify's
    // `onResponse` doesn't tell: the handler may then still be running, and leave its work later.
    reply.raw.once("close", () => {
      LEFT.set(request, (work) => {
        add(work, request.log);
      });
      for (const work of left) add(work, request.log);
    });
    done();
  });
  app.addHook("onClose", async () => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, closeWaitMs)));
    await Promise.race([settled(), late]);
    clearTimeout(timer);
    for (const { log } of queue.splice(0)) dropped(log);
  });
}
