// The command path's replay (services/api/src/command.ts `runCommand`; T6, T7, T54): a stored
// answer goes back to its caller only once the command's policy, asked again, still allows it. No
// operation built yet can lose its caller's access between two retries without its session check
// refusing first, so the path is driven here directly, through a route of the test's own.
import { randomUUID } from "node:crypto";
import { runCommand, type Deps, type Refusing } from "@monbro/api";
import Fastify from "fastify";
import { afterAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer } from "./places.ts";

const kit = makeKit();
const deps: Deps = {
  sql: kit.sql,
  healthSql: kit.sql,
  clock: kit.clock,
  auth: kit.auth,
  sms: kit.sms,
  environment: "dev",
  storage: kit.storage,
  language: kit.language,
  embedding: kit.embedding,
  speech: kit.speech,
};
const OPERATION = "testReplay";

afterAll(async () => {
  await kit.sql`DELETE FROM app.idempotency_record WHERE operation_id = ${OPERATION}`;
  await kit.close();
});

/** A route whose command answers a fresh id each time it runs, so a replay shows as the same id. */
function routeFor(callerId: string, policy: () => Refusing) {
  const app = Fastify();
  app.post("/v1/test", async (request, reply) => {
    const key = (request.headers["idempotency-key"] as string | undefined) ?? "";
    return runCommand(
      deps,
      reply,
      {
        callerId,
        operationId: OPERATION,
        key,
        hash: Buffer.alloc(32, 7),
        mayReplay: () => Promise.resolve(policy()),
      },
      async (tx) => ({
        ok: {
          status: 201,
          audience: "everyone",
          schema: "Category",
          value: { id: `cat_${randomUUID().slice(0, 8)}`, name: "Rayon" },
          now: await kit.clock.sample(tx),
        },
      }),
    );
  });
  return app;
}

describe("a replay (T54)", () => {
  it("answers the stored answer while the policy allows it, and its refusal once it doesn't, keeping the receipt", async () => {
    const caller = await buyer(kit);
    let refusal: Refusing;
    const app = routeFor(caller.id, () => refusal);
    const key = randomUUID();
    const send = () =>
      app.inject({ method: "POST", url: "/v1/test", headers: { "idempotency-key": key }, payload: {} });
    const first = await send();
    expect(first.statusCode).toBe(201);
    const again = await send();
    expect(again.body).toBe(first.body);

    refusal = { refusal: "NOT_FOUND" };
    const refused = await send();
    expect(refused.statusCode).toBe(404);
    expect(refused.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    expect(refused.body).not.toContain(first.json<Json>()["id"] as string);

    refusal = undefined;
    expect((await send()).body).toBe(first.body);
    await app.close();
  });
});
