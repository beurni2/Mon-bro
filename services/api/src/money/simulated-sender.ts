// The simulated partner's messages (T56; docs/plans/stage-4-money-script.md): it stands for a company outside, so what it
// says reaches us as a real one's would, over HTTP, at the public route `POST /v1/provider-events/{provider}`. On `dev`
// the worker's process sends them, beside its jobs, so a job that takes long delays none.

import type postgres from "postgres";
import { errorKind } from "../health.ts";
import { pause } from "../worker-loop.ts";
import { simulatedPartnerPresent, type SimulatedPartner } from "./simulated-partner.ts";

/** How long our route has to answer one message; without an answer the partner sends it again. */
const ANSWER_MS = 10_000;
/** The wait between two looks for a message that's due. */
const LOOK_EVERY_MS = 1_000;
/** The wait while the partner has no books yet, and after an error of the database's. */
const LATER_MS = 30_000;

/** Where its messages go, from the API's own address: HTTPS, or a test's loopback. */
export function routeOf(apiUrl: string | undefined): string {
  if (apiUrl === undefined || !/^(?:https:\/\/[a-z0-9.-]+|http:\/\/127\.0\.0\.1:\d+)$/u.test(apiUrl)) {
    throw new Error("money: MONBRO_API_URL must be the API's address, https://…, for the simulated partner's messages");
  }
  return `${apiUrl}/v1/provider-events/simulated`;
}

export interface Sending {
  readonly sql: postgres.Sql;
  readonly theirs: SimulatedPartner;
  readonly route: string;
}

/**
 * Sends its messages one by one as they come due, until `signal` aborts: the one in hand is finished first. A message
 * that isn't taken goes again, and says so in the log, by the answer's status or the error's kind alone (T57).
 */
export async function runSender(
  { sql, theirs, route }: Sending,
  signal: AbortSignal,
  options: {
    readonly lookEveryMs?: number;
    readonly laterMs?: number;
    readonly answerMs?: number;
    readonly log?: { write(line: string): void };
  } = {},
): Promise<void> {
  const later = options.laterMs ?? LATER_MS;
  const failed = (msg: string, error: string) => {
    // A log's time is the process's, and decides nothing (T1).
    (options.log ?? process.stdout).write(`${JSON.stringify({ level: 50, time: Date.now(), msg, error })}\n`);
  };
  /** Whether our route answered that it stored the message. */
  const post = async (delivery: Delivery) => {
    const answer = await postTo(route, delivery, options.answerMs ?? ANSWER_MS).catch(kindOf);
    if (answer !== 204) failed("simulated_message_not_taken", String(answer));
    return answer === 204;
  };
  // The script `money` makes its books at its first run, so a worker that started before looks again.
  let open = false;
  while (!signal.aborted) {
    try {
      open ||= await simulatedPartnerPresent("dev", sql);
      const sent = open ? await theirs.sendDue(post, 1) : 0;
      if (sent === 0) await pause(open ? (options.lookEveryMs ?? LOOK_EVERY_MS) : later, signal);
    } catch (error) {
      failed("simulated_partner_failed", errorKind(error));
      await pause(later, signal);
    }
  }
}

type Delivery = Parameters<Parameters<SimulatedPartner["sendDue"]>[0]>[0];

/** What stopped a call: `fetch` puts it behind an error of its own that says nothing. */
const kindOf = (error: unknown) => errorKind(error instanceof Error && error.cause !== undefined ? error.cause : error);

/** What our route answered, by its status. */
async function postTo(route: string, { headers, body }: Delivery, answerMs: number): Promise<number> {
  const answer = await fetch(route, {
    method: "POST",
    headers: Object.entries(headers).flatMap(([name, value]) =>
      typeof value === "string" ? [[name, value] as [string, string]] : [],
    ),
    body: new Uint8Array(body),
    redirect: "error",
    signal: AbortSignal.timeout(answerMs),
  });
  await answer.body?.cancel();
  return answer.status;
}
