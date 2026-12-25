// « Compte de versement », M18 (the contract's getPayoutAccount, requestPayoutAccountCode and changePayoutAccount; spec
// §18, §32; FQ129; T6, T7, T9, T13, T20, T21, T24, T42, T54, T55; docs/plans/stage-4-payout-account.md). An owner of the
// shop gives the account that receives its payouts, with a code sent to their own number. The partner is then asked
// whose it is (./money/account-check.ts), under the name Mon Bro verified: nobody types one here.
//
// The number is in no answer, event, audit line or log, and its row holds it sealed until the partner has answered.

import type { ErrorCodeName } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem, type ErrorFacts } from "./answers.ts";
import {
  checkCode,
  countCode,
  countersOf,
  lockAsking,
  lockTry,
  spendCode,
  type Checked,
  type Tried,
} from "./auth/code-limits.ts";
import { LIMITS } from "./auth/limits.ts";
import { codeHash } from "./auth/tokens.ts";
import { audit, idempotencyKey, outbox, receiptKept, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import type { PartnerAdapter } from "./money/partner.ts";
import { accountView, verifiedNames, type Holder } from "./money/payout-accounts.ts";
import { changeDigest, payoutKeys, sealNumber } from "./money/payout-number.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { contractInstant, later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

interface Change {
  readonly challenge_id: string;
  readonly code: string;
  readonly installation_id: string;
  readonly network_id: string;
  readonly holder: Holder;
  readonly phone: string;
}

const merchantOf = (request: FastifyRequest) => (request.params as { merchant_id: string }).merchant_id;

export async function getPayoutAccount(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const merchantId = merchantOf(request);
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "payout_account.read", merchantId });
    return "refusal" in who ? who : { view: await accountView(tx, merchantId, deps.partner, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "PayoutAccountView", answer.view);
}

/** The caller's own sign-in number, where the code goes. */
async function ownNumber(tx: Tx, request: FastifyRequest): Promise<string> {
  const actor = request.authenticated?.actor;
  const [row] = await tx<{ phone_e164: string }[]>`
    SELECT phone_e164 FROM app.user_phone WHERE user_id = ${actor?.kind === "person" ? actor.userId : ""}
  `;
  return row?.phone_e164 ?? "";
}

/**
 * Sends the code (requestPayoutAccountCode): the owner first, then a shop Studio decided on and a partner to pay it,
 * then the limits, which are a sign-in's and count apart (T21). It's kept as its keyed hash, for this owner, this shop
 * and this installation, and replaces the owner's last one. It's sent after the commit, to their own number.
 */
export async function requestPayoutAccountCode(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const merchantId = merchantOf(request);
  const { installation_id } = request.body as { installation_id: string };
  const installationId = installation_id.toLowerCase();
  const answer = await deps.sql.begin(async (tx) => {
    const asked = { action: "merchant.manage", merchantId } as const;
    // The policy before a lock is taken for whoever asks, holding nothing, then again after them.
    const before = await allowed(deps, tx, request, asked, false);
    if ("refusal" in before) return before;
    const phone = await ownNumber(tx, request);
    const counters = countersOf("payout_account", phone, installationId);
    await lockAsking(tx, counters);
    const who = await allowed(deps, tx, request, asked);
    if ("refusal" in who) return who;
    if (deps.partner === undefined || (await verifiedNames(tx, merchantId)).size === 0)
      return { refusal: "STATE_CONFLICT" as const };
    const now = who.now.epochMicroseconds;
    const counted = await countCode(tx, counters, now);
    if (counted.kind === "limited")
      return { refusal: "RATE_LIMITED" as const, facts: { retry_after_seconds: counted.retryAfterSeconds } };
    const code = deps.sms.codeFor(phone);
    const challengeId = newId("pcc");
    const expiresAt = later(now, LIMITS.codeLife);
    await tx`DELETE FROM app.payout_account_code WHERE user_id = ${who.person.userId}`;
    await tx`
      INSERT INTO app.payout_account_code (id, user_id, merchant_id, installation_id, code_hash, created_at, expires_at)
      VALUES (${challengeId}, ${who.person.userId}, ${merchantId}, ${installationId},
              ${codeHash(deps.auth.sessionKey, challengeId, code)}, ${pgInstant(now)}, ${pgInstant(expiresAt)})
    `;
    return {
      phone,
      code,
      value: {
        challenge_id: challengeId,
        phone_suffix: phone.slice(-2),
        expires_at: contractInstant(expiresAt),
        resend_available_at: contractInstant(counted.resendAt),
        server_time: contractInstant(now),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  await deps.sms.send(answer.phone, answer.code, "payout_account");
  return send(reply, 202, "self", "PayoutAccountCode", answer.value);
}

/** What a change says, once it's one the shop may make: its partner, its network and the name it's under. */
interface Offered {
  readonly partner: PartnerAdapter;
  readonly network: { readonly id: string; readonly name: string };
  readonly nameId: string;
}

/** The contract's refusals before the code, in its order. */
async function offered(deps: Deps, tx: Tx, merchantId: string, body: Change): Promise<Offered | Refused> {
  const names = await verifiedNames(tx, merchantId);
  if (names.size === 0) return { refusal: "STATE_CONFLICT" };
  const network = deps.partner?.payoutNetworks.find(({ id }) => id === body.network_id);
  if (deps.partner === undefined || network === undefined)
    return { refusal: "INVALID_REQUEST", facts: { param: "network_id" } };
  const name = names.get(body.holder);
  if (name === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "holder" } };
  return { partner: deps.partner, network, nameId: name.id };
}

const refusalOf = (checked: Exclude<Checked, { kind: "right" }>): { refusal: ErrorCodeName; facts?: ErrorFacts } =>
  checked.kind === "expired"
    ? { refusal: "CODE_EXPIRED" }
    : { refusal: "CODE_INVALID", facts: { attempts_left: checked.attemptsLeft } };

/** The code as this change gives it: `theirs` when this owner asked for it, for this shop. */
async function codeTried(tx: Tx, request: FastifyRequest, merchantId: string, body: Change) {
  const phone = await ownNumber(tx, request);
  const installationId = body.installation_id.toLowerCase();
  const tried: Tried = {
    table: "payout_account_code",
    number: countersOf("payout_account", phone, installationId).number,
    challengeId: body.challenge_id,
  };
  const actor = request.authenticated?.actor;
  // Who asked for it, and for which shop, never change.
  const [row] = await tx<{ theirs: boolean }[]>`
    SELECT user_id = ${actor?.kind === "person" ? actor.userId : ""} AND merchant_id = ${merchantId} AS theirs
    FROM app.payout_account_code WHERE id = ${body.challenge_id}
  `;
  return { tried, given: { code: body.code, installationId, theirs: row?.theirs ?? false } };
}

/**
 * Gives the account, or another in its place (changePayoutAccount). A wrong code counts though its change is refused, so
 * it's tried first in a transaction of its own, which a request already answered goes past; the command then checks it
 * again under its own locks, and uses it up.
 */
export async function changePayoutAccount(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const merchantId = merchantOf(request);
  const body = request.body as Change;
  const asked = { action: "merchant.manage", merchantId } as const;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the shop learns nothing from the header (T7).
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, asked));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const keys = payoutKeys(deps.auth.pickupKey);
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "changePayoutAccount",
    key,
    hash: requestHash(request.method, request.url, {
      ...body,
      code: changeDigest(keys, merchantId, "code", body.code),
      phone: changeDigest(keys, merchantId, "phone", body.phone),
    }),
    mayReplay: async (tx: Tx) => {
      const who = await allowed(deps, tx, request, asked);
      return "refusal" in who ? who : undefined;
    },
  };
  const refused = await deps.sql.begin(async (tx): Promise<Refused | undefined> => {
    const before = await allowed(deps, tx, request, asked, false);
    if ("refusal" in before) return before;
    const { tried, given } = await codeTried(tx, request, merchantId, body);
    await lockTry(tx, tried);
    // A request already answered goes on to its answer: its code is used up. It may be the very one this waited behind.
    if (await receiptKept(tx, receipt)) return undefined;
    const who = await allowed(deps, tx, request, asked);
    if ("refusal" in who) return who;
    const change = await offered(deps, tx, merchantId, body);
    if ("refusal" in change) return change;
    const checked = await checkCode(tx, deps, tried, given, who.now.epochMicroseconds);
    return checked.kind === "right" ? undefined : refusalOf(checked);
  });
  if (refused !== undefined) return problem(reply, refused.refusal, refused.facts);

  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The shop's row before its verification, as its other commands take them (ADR-077): the account refers to it. The
    // verification, so a name corrected meanwhile is seen. Two changes take turns on the number's counters.
    await tx`SELECT 1 FROM app.merchant WHERE id = ${merchantId} FOR KEY SHARE`;
    await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${merchantId} FOR SHARE`;
    const { tried, given } = await codeTried(tx, request, merchantId, body);
    await lockTry(tx, tried);
    await tx`SELECT 1 FROM app.payout_account WHERE merchant_id = ${merchantId} AND replaced_at IS NULL FOR UPDATE`;
    const who = await allowed(deps, tx, request, asked);
    if ("refusal" in who) return who;
    const change = await offered(deps, tx, merchantId, body);
    if ("refusal" in change) return change;
    const checked = await checkCode(tx, deps, tried, given, who.now.epochMicroseconds);
    if (checked.kind !== "right") return refusalOf(checked);
    await spendCode(tx, tried, who.now.epochMicroseconds);

    const at = pgInstant(who.now.epochMicroseconds);
    await tx`
      UPDATE app.payout_account SET replaced_at = ${at}, number_sealed = NULL, version = version + 1
      WHERE merchant_id = ${merchantId} AND replaced_at IS NULL
    `;
    const accountId = newId("pac");
    await tx`
      INSERT INTO app.payout_account ${tx({
        id: accountId,
        merchant_id: merchantId,
        provider: change.partner.provider,
        environment: change.partner.environment,
        simulated: change.partner.simulated,
        network_id: change.network.id,
        network: change.network.name,
        number_suffix: body.phone.slice(-2),
        number_sealed: sealNumber(keys, accountId, body.phone),
        holder: body.holder,
        verified_name_id: change.nameId,
        state: "checking",
        given_at: at,
        given_by: who.person.userId,
        version: 1,
      })}
    `;
    await jobDue(tx, "payout_account.check", accountId, newId("job"), who.now);
    await audit(tx, {
      actorId: who.person.userId,
      action: "payout_account.change",
      targetType: "payout_account",
      targetId: accountId,
      reason: null,
      requestId: request.id,
      now: who.now,
    });
    await outbox(tx, {
      type: "payout_account.changed",
      aggregateType: "payout_account",
      aggregateId: accountId,
      aggregateVersion: 1,
      requestId: request.id,
      now: who.now,
      payload: { merchant_id: merchantId },
    });
    const value = await accountView(tx, merchantId, deps.partner, who.now);
    return { ok: { status: 201, audience: "branch", schema: "PayoutAccountView", value, now: who.now } };
  });
}
