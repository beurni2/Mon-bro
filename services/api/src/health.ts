// GET /v1/health (the contract's getHealth): 200 with the database's clock when the API and its
// database answer, 503 with no body when the database doesn't. Public, and it carries nothing but
// the server's clock (T1). The time comes from the time module, so on `dev` it shows the dev
// clock's time (T5). It asks on a connection of its own (./db/connection.ts `HEALTH_LINK`): Fly sends
// nobody to a Machine whose check fails (infra/api/fly.toml), so requests that keep every other
// connection busy must not make it fail. Nor may other checks: anyone may ask, so those that come while
// one is being answered share its answer, and one question at a time reaches the database.

import type { FastifyReply, FastifyRequest } from "fastify";
import { bare, JSON_TYPE, NO_STORE } from "./answers.ts";
import { project } from "./authz/projections.ts";
import type { Deps } from "./deps.ts";
import { toInstant, type ServerNow } from "./time/clock.ts";

/** The question each health connection is being asked. */
const ASKED = new WeakMap<Deps["healthSql"], Promise<ServerNow>>();

/** The database's clock: a question of its own, or the one being asked. */
function databaseClock({ healthSql, clock }: Deps): Promise<ServerNow> {
  const asked = ASKED.get(healthSql);
  if (asked !== undefined) return asked;
  const asks = healthSql.begin((tx) => clock.sample(tx)).finally(() => ASKED.delete(healthSql));
  ASKED.set(healthSql, asks);
  return asks;
}

export async function health(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  let serverTime: string;
  try {
    serverTime = toInstant(await databaseClock(deps));
  } catch (error) {
    // Its kind only: a driver's message can quote a connection string's parts or a row's values (T13).
    request.log.warn({ event: "health_database_unavailable", kind: errorKind(error) }, "database unavailable");
    return bare(reply, 503);
  }
  const body = project("everyone", "Health", { status: "ok", server_time: serverTime });
  return reply.code(200).header("cache-control", NO_STORE).type(JSON_TYPE).send(JSON.stringify(body));
}

/** An error's class and code, never its message (T13). */
export function errorKind(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" && /^[A-Z0-9_]{1,40}$/u.test(code) ? `${error.name}:${code}` : error.name;
  }
  return typeof error;
}
