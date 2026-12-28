// A plan's terms in the shop's own words, for a branch's staff (the contract's createCampaignGuidance,
// getCampaignGuidance, sendCampaignGuidanceMessage and discardCampaignGuidance; M13; ai §3, §4.2, §10.1, §12.1; FQ98,
// FQ100; ADR-061; T1, T6, T7, T9, T10, T20, T54, T66 to T69; docs/plans/stage-6-guided-terms.md). A session is bound to
// its branch and is its maker's alone, while they hold `publish_offers` there (./shop-guidance.ts). It holds what its
// last message said, numbers and days alone, read by the server in the shop's words (./ai/campaign.ts), and never what
// an earlier one did: the shop corrects M13's own fields, which stay on its phone and which the session never learns.
// So no answer is tapped, and nothing here checks, publishes or keeps a plan (T67): `previewBranchCampaign` and
// `publishBranchCampaign` do, on the shop's own press. It takes no voice: a message naming a recording answers it
// missing.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { readTerms, validatedTerms, type Reading, type TermsSaid } from "./ai/campaign.ts";
import { withoutContacts } from "./ai/contacts.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
import { termsContextOf } from "./ai/prompts.ts";
import { ENDED, type Step } from "./ai/sessions.ts";
import {
  idempotencyKey,
  lockGeography,
  lockSwitches,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import {
  available,
  callerId,
  MESSAGES,
  sendGuidanceMessage,
  SESSION_LIFE_US,
  sessionCommand,
  sessionRows as rowsOf,
  statusAt,
  toJson,
  turnAt,
  understandingNow,
  written,
  type MessageMode,
  type SessionRow,
} from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { branchRef } from "./leads.ts";
import { send } from "./respond.ts";
import { mayAtShop, shopPlace, shopPolicy } from "./shop-guidance.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

const MODE = "merchant_offering_plan_creation";
const SWITCH = "ai_merchant_guidance";

type TermsRow = SessionRow<Reading, never>;

const sessionRows = (tx: postgres.TransactionSql, id: string, lock: boolean) => rowsOf<Reading, never>(tx, id, lock);

const NOTHING: Reading = { heard: {}, unsure: [] };
const DESCRIBE: Step = { component: "describe", question: "describe_terms", skippable: false };
const CHECK: Step = { component: "confirm_values", question: "confirm_values", skippable: false };
const MANUAL: Step = { component: "manual", question: "manual_form", skippable: false };

// ---- The answer.

/** The contract's CampaignGuidance, for its maker alone (T9): the branch, and what the last message said. */
async function sessionOf(tx: postgres.TransactionSql, row: TermsRow, now: ServerNow): Promise<Record<string, unknown>> {
  const branch = row.branch_id === null ? undefined : await branchRef(tx, row.branch_id);
  if (branch === undefined) throw new Error("campaign-guidance: a session's branch isn't there");
  const status = statusAt(row, now);
  const open = !(ENDED as readonly string[]).includes(status);
  const reading = open && (await understandingNow(tx, row.id, now));
  // After an answer no model gave in shape, the session still holds the message before it: none of this one's.
  const { heard, unsure } = row.step.component === "manual" ? NOTHING : row.terms;
  return {
    id: row.id,
    version: row.version,
    status: reading ? "understanding" : status,
    step: row.step,
    voice_available: false,
    messages_left: row.messages_left,
    created_at: contractInstant(BigInt(row.created_us)),
    expires_at: contractInstant(BigInt(row.expires_us)),
    server_time: contractInstant(now.epochMicroseconds),
    mode: MODE,
    branch,
    heard,
    unsure,
  };
}

const ok = (value: Record<string, unknown>, now: ServerNow): Outcome => ({
  ok: { status: 201, audience: "branch", schema: "CampaignGuidance", value, now },
});

// ---- The operations.

/**
 * A shop's new session at the path's branch (createCampaignGuidance; M13; ai §10.1), under its key, for its staff
 * holding `publish_offers`: AI_UNAVAILABLE before anything is kept with `ai_merchant_guidance` off or the month's
 * inference stopped (T69), so M13's fields work as built. Each account makes at most `guidance_sessions`' sessions in
 * its window, whatever their mode (FQ100): refused RATE_LIMITED before the command, a committed key's replay never
 * limited.
 */
export async function createCampaignGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => mayAtShop(MODE, deps, tx, request, branchId, null));
  if (before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createCampaignGuidance",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx: postgres.TransactionSql, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      return mayAtShop(MODE, deps, tx, request, branchId, typeof made === "string" ? made : null);
    },
  };
  const turn = await turnAt(deps, receipt.callerId, ["guidance_sessions"], receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    const who = await shopPolicy(MODE, deps, tx, request, branchId, null, true);
    if ("refusal" in who) return who;
    const now = who.now;
    if (!(await available(tx, SWITCH, now))) return { refusal: "AI_UNAVAILABLE" };
    const prompt = ACTIVE_PROMPTS.find((each) => each.mode === MODE);
    if (prompt === undefined) throw new Error("campaign-guidance: no prompt version for the mode");
    const id = newId("aig");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.ai_session (id, user_id, mode, branch_id, status, version, terms, step, candidates,
                                  extra_zone_ids, messages_left, prompt_version, response_version, created_at,
                                  updated_at, expires_at)
      VALUES (${id}, ${who.person.userId}, ${MODE}, ${branchId}, 'created', 1, ${tx.json(toJson(NOTHING))},
              ${tx.json(toJson(DESCRIBE))}, '[]'::jsonb, '{}'::text[], ${MESSAGES}, ${prompt.promptVersion},
              ${prompt.responseVersion}, ${at}, ${at}, ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)})`;
    const [row] = await sessionRows(tx, id, false);
    if (row === undefined) throw new Error("campaign-guidance: a session just made isn't there");
    return ok(await sessionOf(tx, row, now), now);
  });
}

/** One session, for its maker (getCampaignGuidance): as it stands, no model call. */
export async function getCampaignGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, guidance_id: sessionId } = request.params as { branch_id: string; guidance_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await shopPolicy(MODE, deps, tx, request, branchId, sessionId, false);
    if ("refusal" in who) return who;
    const [row] = await sessionRows(tx, sessionId, false);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    return { value: await sessionOf(tx, row, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "CampaignGuidance", answer.value);
}

/**
 * The maker ends the session (discardCampaignGuidance; M13 closing, its plan published, a branch switch, sign-out),
 * under its key, with no `If-Match`: `discarded`; one already discarded, expired or failed answers as it is.
 */
export async function discardCampaignGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = shopPlace(MODE, deps, request);
  const command = { operationId: "discardCampaignGuidance", sessionId, policy, limited: null };
  return sessionCommand<Reading, never>(deps, request, reply, command, async (tx, row, now) => {
    const status = statusAt(row, now);
    // A shop's session never completes (0042's `ai_session_shop_ends`): kept as the buyer's discard answers it.
    if (status === "completed") return { refusal: "STATE_CONFLICT" };
    if ((ENDED as readonly string[]).includes(status)) return ok(await sessionOf(tx, row, now), now);
    const after = await written(tx, row, now, { status: "discarded" });
    return ok(await sessionOf(tx, after, now), now);
  });
}

/**
 * A plan's terms, as the pipeline reads them: the model is given the words alone, says which of them are about what,
 * and the server reads the numbers and the days there by its own clock, once the session is locked again (T1, T67).
 */
export const TERMS_WORDS: MessageMode<Reading, never, TermsSaid, string> = {
  mode: MODE,
  operationId: "sendCampaignGuidanceMessage",
  switchKey: SWITCH,
  turns: [],
  // Its context searches nothing: the words reach no embedding model (T68).
  embeds: false,
  cleaned: withoutContacts,
  context: (_tx, _row, words) => {
    const context = termsContextOf(words);
    return Promise.resolve({ context, heard: (JSON.parse(context) as { readonly words: string }).words });
  },
  validate: validatedTerms,
  merge: (_tx, _row, said, words, _spoken, now) => {
    const terms = readTerms(said, words, now.epochMicroseconds);
    const found = Object.keys(terms.heard).length > 0;
    const step = found || terms.unsure.length > 0 ? CHECK : MANUAL;
    return Promise.resolve({ status: found ? "ready_for_review" : "awaiting_clarification", terms, step });
  },
  // The pipeline asks this only of the manual step a failed validation leads to, which awaits the shop.
  statusOf: (_step, first) => (first ? "created" : "awaiting_clarification"),
  answer: async (tx, _deps, row, now) => ok(await sessionOf(tx, row, now), now),
};

/**
 * The shop's words (sendCampaignGuidanceMessage; M13), under the message's key and `If-Match`, for the session's maker
 * alone, through the shared pipeline: the lease, the call with no transaction open, the merge, each call charged last
 * (ADR-061).
 */
export async function sendCampaignGuidanceMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = shopPlace(MODE, deps, request);
  return sendGuidanceMessage(deps, request, reply, sessionId, TERMS_WORDS, policy);
}
