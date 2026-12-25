// Who asks the server about money in the tests, in the app or in Studio, and what it answers them, checked against the
// contract.
import { randomUUID } from "node:crypto";
import { plantSession } from "@monbro/api/testing";
import { OPERATIONS } from "@monbro/contracts";
import Schema from "typebox/schema";
import { expect } from "vitest";
import { randomId } from "../random.ts";
import { OPENED } from "./orders.ts";
import type { PaymentWorld } from "./payment-world.ts";

export type Json = Record<string, unknown>;
export type StudioRole = "finance" | "admin" | "support";

/** Who the tests of this file made beside the orders' buyers, for `removeOrders`. */
export const people: string[] = [];

/** The buyer of an order. */
export async function buyerOf(world: PaymentWorld, orderId: string): Promise<string> {
  const [row] = await world.sql<[{ user_id: string }]>`SELECT user_id FROM app.paid_order WHERE id = ${orderId}`;
  return row.user_id;
}

/** Someone with an account; an operator when `role` says so. */
export async function someone(world: PaymentWorld, role?: StudioRole): Promise<string> {
  const id = randomId("usr");
  people.push(id);
  await world.sql.begin(async (tx) => {
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${id}, 1, ${OPENED}, ${OPENED})`;
    if (role !== undefined)
      await tx`INSERT INTO app.studio_role (id, user_id, role, granted_at) VALUES (${randomId("srl")}, ${id}, ${role}, ${OPENED})`;
  });
  return id;
}

/** One request of `who`'s, in the app or in Studio, signed in for it. */
export async function ask(
  world: PaymentWorld,
  who: string,
  method: "GET" | "POST",
  path: string,
  body?: Json,
  headers: Readonly<Record<string, string>> = {},
) {
  const session = await plantSession(world, who, path.startsWith("/v1/studio/") ? "studio" : "app", randomUUID());
  return world.app.inject({
    method,
    url: path,
    headers: { ...headers, authorization: `Bearer ${session.accessToken}` },
    ...(body === undefined ? {} : { payload: body }),
  });
}
type Answer = Awaited<ReturnType<typeof ask>>;

/** What an answer says, once it's what the contract says of `operation`. */
export function readAs(operation: string, answer: Answer): Json {
  const op = OPERATIONS.find(({ id }) => id === operation);
  if (op === undefined || !("json" in op.ok)) throw new Error(`no answer to check of ${operation}`);
  if (answer.statusCode !== op.ok.status) throw new Error(`${operation} answered ${answer.body}`);
  const [, errors] = Schema.Compile(op.ok.json).Errors(answer.json<Json>());
  expect(errors).toEqual([]);
  return answer.json<Json>();
}
/** What an operation answered `who`, as its contract says. */
export async function answered(
  world: PaymentWorld,
  who: string,
  operation: string,
  path: string,
  body?: Json,
  headers?: Readonly<Record<string, string>>,
): Promise<Json> {
  const op = OPERATIONS.find(({ id }) => id === operation);
  return readAs(operation, await ask(world, who, op?.method === "get" ? "GET" : "POST", path, body, headers));
}
/** The status and the code of a refusal. */
export async function refusal(answer: Promise<Answer>): Promise<[number, string]> {
  const { statusCode, body } = await answer;
  return [statusCode, (JSON.parse(body) as { code: string }).code];
}
