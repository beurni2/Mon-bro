// A successful answer: the value projected for its audience (T9), as JSON, for its caller alone.

import type { FastifyReply } from "fastify";
import { JSON_TYPE, NO_STORE } from "./answers.ts";
import { project, type Audience } from "./authz/projections.ts";

export function send(
  reply: FastifyReply,
  status: 200 | 201 | 202,
  audience: Audience,
  schema: string,
  value: Readonly<Record<string, unknown>>,
): FastifyReply {
  return reply
    .code(status)
    .header("cache-control", NO_STORE)
    .type(JSON_TYPE)
    .send(JSON.stringify(project(audience, schema, value)));
}
