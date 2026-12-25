// POST /v1/provider-events/{provider} (the contract's receiveProviderEvent; spec §15, §30; T34, T56; F03;
// docs/plans/stage-4-payments.md section 5): a payment partner's message, for its servers alone. The signature is
// checked over the body's bytes, which ./app.ts hands over unread for this route, and nothing else is: not a session,
// not an address. It answers once the message is stored with its job, and says nothing of what the message does.

import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { keepMessage } from "./money/partner-messages.ts";

export async function receiveProviderEvent(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { provider } = request.params as { provider: string };
  const { partner, sql, clock } = deps;
  if (partner?.provider !== provider) return problem(reply, "NOT_FOUND");
  const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  const now = await sql.begin((tx) => clock.sample(tx));
  const event = partner.readEvent({ headers: request.headers, body }, now.epochMicroseconds);
  if (typeof event === "string") {
    // Which check failed, and nothing of the message (T13, T57).
    request.log.warn({ event: "partner_message_refused", reason: event }, "message refused");
    return problem(reply, "UNAUTHENTICATED");
  }
  await sql.begin(async (tx) => keepMessage(tx, partner, event, body, await clock.sample(tx)));
  return reply.code(204).send();
}
