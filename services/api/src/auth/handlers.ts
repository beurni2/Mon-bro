// The sign-in's routes (the contract's requestSignInCode, verifySignInCode, enrollSecondFactor,
// verifySecondFactor, refreshSession and signOut): each reads its body, as the contract validated
// it, runs its command, and answers through the projections (T9). Every code answer, and
// RATE_LIMITED, is the same for every number (T21). No handler logs a number, a code, a token, an
// installation or a challenge (T13).

import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "../answers.ts";
import type { Deps } from "../deps.ts";
import { contractInstant } from "../time/instants.ts";
import { send } from "../respond.ts";
import { enroll, verifySecondFactor } from "./second-factor.ts";
import { refreshSession, signOut, type IssuedSession } from "./sessions.ts";
import { requestCode, verifyCode } from "./sign-in.ts";

type Body = Readonly<Record<string, string>>;

/**
 * The body's installation id, lower-case: the contract takes a UUID in either case, and Postgres
 * gives one back in lower case, so every comparison and every limit's key uses that form.
 */
function installationOf(body: Body): string {
  return (body["installation_id"] ?? "").toLowerCase();
}

/**
 * A locked second factor's wait: no time ends a lock, only the staff-grant script, but the
 * contract's RATE_LIMITED always says how long to wait, so it says the longest it allows, a day.
 */
const LOCKED_WAIT_SECONDS = 86_400;

function sessionValue(session: IssuedSession): Record<string, unknown> {
  return {
    access_token: session.accessToken,
    access_expires_at: contractInstant(session.accessExpiresAt),
    refresh_token: session.refreshToken,
    refresh_expires_at: contractInstant(session.refreshExpiresAt),
    server_time: contractInstant(session.now),
  };
}

function signedIn(reply: FastifyReply, session: IssuedSession): FastifyReply {
  return send(reply, 200, "self", "SignedIn", { step: "signed_in", session: sessionValue(session) });
}

export async function requestSignInCode(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Body;
  const phone = body["phone"] ?? "";
  const outcome = await requestCode(deps, phone, installationOf(body));
  if (outcome.kind === "limited")
    return problem(reply, "RATE_LIMITED", { retry_after_seconds: outcome.retryAfterSeconds });
  return send(reply, 202, "self", "CodeChallenge", {
    challenge_id: outcome.challengeId,
    phone_suffix: phone.slice(-2),
    expires_at: contractInstant(outcome.expiresAt),
    resend_available_at: contractInstant(outcome.resendAt),
    server_time: contractInstant(outcome.now),
  });
}

export async function verifySignInCode(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Body;
  const client = body["client"] === "studio" ? "studio" : "app";
  const outcome = await verifyCode(deps, body["challenge_id"] ?? "", body["code"] ?? "", installationOf(body), client);
  switch (outcome.kind) {
    case "expired":
      return problem(reply, "CODE_EXPIRED");
    case "invalid":
      return problem(reply, "CODE_INVALID", { attempts_left: outcome.attemptsLeft });
    case "forbidden":
      return problem(reply, "FORBIDDEN");
    case "signed_in":
      return signedIn(reply, outcome.session);
    case "second_factor":
      return send(reply, 200, "self", "SecondFactorNeeded", {
        step: "second_factor",
        second_factor_token: outcome.token,
        enrollment_required: outcome.enrollmentRequired,
        expires_at: contractInstant(outcome.expiresAt),
        server_time: contractInstant(outcome.now),
      });
  }
}

export async function enrollSecondFactor(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Body;
  const outcome = await enroll(deps, body["second_factor_token"] ?? "", installationOf(body));
  switch (outcome.kind) {
    case "unauthenticated":
      return problem(reply, "UNAUTHENTICATED");
    case "forbidden":
      return problem(reply, "FORBIDDEN");
    case "state_conflict":
      return problem(reply, "STATE_CONFLICT");
    case "enrolling":
      return send(reply, 200, "self", "SecondFactorEnrollment", {
        otpauth_uri: outcome.uri,
        expires_at: contractInstant(outcome.expiresAt),
        server_time: contractInstant(outcome.now),
      });
  }
}

export async function verifySecondFactorStep(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Body;
  const outcome = await verifySecondFactor(
    deps,
    body["second_factor_token"] ?? "",
    body["totp_code"] ?? "",
    installationOf(body),
  );
  switch (outcome.kind) {
    case "unauthenticated":
      return problem(reply, "UNAUTHENTICATED");
    case "forbidden":
      return problem(reply, "FORBIDDEN");
    case "locked":
      return problem(reply, "RATE_LIMITED", { retry_after_seconds: LOCKED_WAIT_SECONDS });
    case "invalid":
      return problem(reply, "TOTP_INVALID", { attempts_left: outcome.attemptsLeft });
    case "signed_in":
      return signedIn(reply, outcome.session);
  }
}

export async function refresh(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as Body;
  const outcome = await refreshSession(deps, body["refresh_token"] ?? "", installationOf(body));
  if (outcome.kind === "refused") return problem(reply, "UNAUTHENTICATED");
  return send(reply, 200, "self", "Session", sessionValue(outcome.session));
}

export async function signOutHandler(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const session = request.authenticated;
  if (session) await signOut(deps, session.sessionId);
  return reply.code(204).send();
}
