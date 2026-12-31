// A lead's private offer guidance, for a branch's staff (the contract's createOfferGuidance,
// getOfferGuidance, sendOfferGuidanceMessage, answerOfferGuidance and discardOfferGuidance; M06; ai §3,
// §4.2, §7.2, §12.1; FQ69, FQ98, FQ100; ADR-061; T1, T6, T7, T8, T9, T10, T20, T22, T24, T54, T65 to T69;
// docs/plans/stage-2a-merchant.md sections 2, 4 and 5). A session is bound to its branch and to the lead at
// the revision it answers, and is its maker's alone: every operation asks the authorization module
// (`guidance.branch`, `answer_requests`) about the path's branch first, so the branch's other staff learn
// FORBIDDEN whatever the session, then about the session, which another staff member's, another branch's
// or another mode's reads as missing (T7, T66). Then the lead, as `createOffer` stands on it
// (./offers.ts `standing`): a request the branch can't read NOT_FOUND exactly as a missing one (T7, T65);
// for a tap or a message, one that ended for the branch STATE_CONFLICT (FQ69) and a revision the request
// has left OFFER_STALE, asked again after the session's lock with the request held `FOR SHARE` and the
// clock read after it (T1, T24). The session holds the lead as `getLead` shows it: never the budget, the
// buyer, the request's description or photos, or another shop's offer (T8, T10, T68). The draft proposes
// M06's structured values (./ai/offer.ts); nothing here sends an offer or moves stock (T22, T67):
// `createOffer` does, under its own key. M06 takes no voice in Stage 2A: a message naming a recording
// answers it missing.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
import {
  appliedOffer,
  firstDraft,
  interpretedOffer,
  nextOfferStep,
  offerStatusOf,
  saysSomething,
  stepAfterOfferWords,
  type Draft,
  type LeadFacts,
  type OfferAnswer,
} from "./ai/offer.ts";
import { offerContextOf } from "./ai/prompts.ts";
import { ENDED, type Step } from "./ai/sessions.ts";
import { validatedOffer, type OfferInterpretation } from "./ai/validate.ts";
import {
  idempotencyKey,
  ifMatch,
  lockGeography,
  lockSwitches,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import { contentOf, versionOf, type VersionJson } from "./catalog-entries.ts";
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
  type Allowed,
  type MessageMode,
  type SessionPolicy,
  type SessionRow,
} from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { intentRows, requirementsOf, type IntentRow } from "./intents.ts";
import { branchRef, firstByTitle, leadMatches, NAMED } from "./leads.ts";
import { standing } from "./offers.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant, requestedInstant } from "./time/instants.ts";

const MODE = "merchant_private_offer";
const SWITCH = "ai_merchant_guidance";

type OfferRow = SessionRow<Draft, never>;

const sessionRows = (tx: postgres.TransactionSql, id: string, lock: boolean) => rowsOf<Draft, never>(tx, id, lock);

// ---- Who may (docs/plans/stage-2a-merchant.md sections 2 and 4).

/**
 * What an operation needs of the lead: to read it (`getOfferGuidance`, the discard: as `getLead` reads it,
 * open or ended for a branch that offered on it); to answer it, the request held (a session made, a tap:
 * open, at the session's revision, as `createOffer` sends on it); or to answer it read, not held (a
 * message's lease, before the account's model call, which T24 locks before the request: the request is held
 * after it, `afterCall`, when the answer is merged).
 */
type Need = "read" | "answer" | "answer-unheld";

/**
 * The lead's refusal to an answer at `revision` (null for a new session): ended STATE_CONFLICT (FQ69), a
 * revision the request has left OFFER_STALE.
 */
function leadRefusal(
  seen: Exclude<Awaited<ReturnType<typeof standing>>, undefined>,
  revision: number | null,
): Refused | undefined {
  if (seen === "ended") return { refusal: "STATE_CONFLICT" };
  if (revision !== null && seen.row.revision !== revision) return { refusal: "OFFER_STALE" };
  return undefined;
}

/**
 * The request held `FOR SHARE` (an edit, a renewal or a close waits), the clock read after it (T1), and the
 * lead asked again: one the branch can't read NOT_FOUND, then `leadRefusal`.
 */
async function heldLead(
  deps: Deps,
  tx: postgres.TransactionSql,
  branchId: string,
  intentId: string,
  revision: number | null,
  who: Extract<Allowed, { readonly now: ServerNow }>,
): Promise<Allowed> {
  await tx`SELECT 1 FROM app.intent WHERE id = ${intentId} FOR SHARE`;
  const now = await deps.clock.sample(tx);
  const held = await standing(tx, branchId, intentId, now);
  if (held === undefined) return { refusal: "NOT_FOUND" };
  const refused = leadRefusal(held, revision);
  if (refused !== undefined) return refused;
  if (held === "ended") throw new Error("offer-guidance: an ended lead not refused");
  // As `createOffer`: a lead with no match left (a registration paused meanwhile) reads as missing (T65).
  const { admitted, exact, alternatives } = await leadMatches(tx, branchId, held.row, held.zones);
  if (!admitted) return { refusal: "NOT_FOUND" };
  // Asked as a shop of the category, with nothing of its own this buyer would take yet (ADR-094): no offer to write.
  if (exact.length + alternatives.length === 0) return { refusal: "STATE_CONFLICT" };
  return { ...who, now };
}

/**
 * The policy at the path's branch, on the private offer's route (`guidance.branch`, `answer_requests`): a
 * missing branch NOT_FOUND; the branch's staff without the task FORBIDDEN whatever the session; then, with
 * `sessionId`, the session as the database has it, its account, branch, mode and lead, which never change
 * (`app.keep_ai_session`): another's, or none, NOT_FOUND alike (T7, T66). Then the lead, the path's
 * (`intentId`) or the session's: one the branch can't read NOT_FOUND, before any lock on it, so a refused
 * branch learns nothing from a wait (T7); to answer it, held `FOR SHARE` (an edit, a renewal or a close
 * waits) with the clock read after it (T1), then asked again: ended for the branch STATE_CONFLICT (FQ69), a
 * revision the session doesn't answer OFFER_STALE. With `hold`, after the session's lock: the caller's
 * grants held, so a revocation under way is waited for (./pro.ts `caller`; T20, T54).
 */
async function offerPolicy(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  place: { readonly branchId: string; readonly sessionId: string | null; readonly intentId: string | null },
  need: Need,
  hold: boolean,
): Promise<Allowed> {
  const branch = await branchFacts(tx, place.branchId);
  if (branch === null) return { refusal: "NOT_FOUND" };
  const [row] =
    place.sessionId === null
      ? []
      : await tx<
          {
            user_id: string;
            branch_id: string | null;
            mode: string;
            lead_intent_id: string | null;
            lead_revision: number | null;
          }[]
        >`
          SELECT user_id, branch_id, mode, lead_intent_id, lead_revision FROM app.ai_session WHERE id = ${place.sessionId}`;
  const session =
    row === undefined ? {} : { session: { ownerId: row.user_id, branchId: row.branch_id ?? "", mode: row.mode } };
  const who = await allowed(
    deps,
    tx,
    request,
    { action: "guidance.branch", branch, routeMode: MODE, ...session },
    hold,
  );
  if ("refusal" in who) return who;
  if (place.sessionId !== null && row === undefined) return { refusal: "NOT_FOUND" };
  const intentId = place.intentId ?? row?.lead_intent_id ?? null;
  if (intentId === null) throw new Error("offer-guidance: a private offer's session without its lead");
  const seen = await standing(tx, place.branchId, intentId, who.now);
  if (seen === undefined) return { refusal: "NOT_FOUND" };
  if (need === "read") return who;
  const revision = row?.lead_revision ?? null;
  if (need === "answer-unheld") return leadRefusal(seen, revision) ?? who;
  return heldLead(deps, tx, place.branchId, intentId, revision, who);
}

/** `offerPolicy` before any lock, and for a replay: its refusal alone, the lead read and never held. */
async function mayAtOffer(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  place: { readonly branchId: string; readonly sessionId: string | null; readonly intentId: string | null },
): Promise<Refusing> {
  const who = await offerPolicy(deps, tx, request, place, "read", false);
  return "refusal" in who ? who : undefined;
}

/**
 * The path's branch and session, and the policy on them for this request, before and after the locks: for
 * a message, the lead read with the session's lock and held after the account's model call (T24).
 */
function placeOf(
  deps: Deps,
  request: FastifyRequest,
  need: "read" | "answer" | "message",
): { sessionId: string; policy: SessionPolicy } {
  const { branch_id: branchId, guidance_id: sessionId } = request.params as { branch_id: string; guidance_id: string };
  const place = { branchId, sessionId, intentId: null };
  const first = (tx: postgres.TransactionSql) => mayAtOffer(deps, tx, request, place);
  if (need !== "message") {
    return { sessionId, policy: { first, locked: (tx) => offerPolicy(deps, tx, request, place, need, true) } };
  }
  return {
    sessionId,
    policy: {
      first,
      locked: (tx) => offerPolicy(deps, tx, request, place, "answer-unheld", true),
      afterCall: async (tx, who) => {
        const [lead] = await tx<{ lead_intent_id: string | null; lead_revision: number | null }[]>`
          SELECT lead_intent_id, lead_revision FROM app.ai_session WHERE id = ${sessionId}`;
        if (lead?.lead_intent_id == null) throw new Error("offer-guidance: a private offer's session without its lead");
        return heldLead(deps, tx, branchId, lead.lead_intent_id, lead.lead_revision, who);
      },
    },
  };
}

// ---- The lead, as the draft's rules and the model's context read it.

/** A registration the lead matches, as the model's context names it: its product's published title. */
interface Match {
  readonly id: string;
  readonly title: string;
  readonly condition: "new" | "used";
  readonly alternative: boolean;
}

/**
 * The lead at `revision` with the branch's matching registrations (`leadMatches`): `facts.matches`, which a step offers
 * to choose among, in the order of the lead's own page (`getLead`'s `matches`); `registrations`, as the model reads them:
 * the exact ones, then the alternatives, each by variant, then condition.
 */
async function leadAt(
  tx: postgres.TransactionSql,
  branchId: string,
  intentId: string,
  revision: number,
): Promise<{ readonly row: IntentRow; readonly facts: LeadFacts; readonly registrations: readonly Match[] }> {
  const [row] = await intentRows(tx, tx`i.id = ${intentId}`, revision);
  if (row === undefined) throw new Error("offer-guidance: a session's lead isn't there");
  const zones = await tx<{ zone_id: string }[]>`
    SELECT zone_id FROM app.intent_zone WHERE intent_id = ${intentId} ORDER BY zone_id COLLATE "C"`;
  const own = await leadMatches(
    tx,
    branchId,
    row,
    zones.map((zone) => zone.zone_id),
  );
  const { exact, alternatives } = own;
  // As the lead's own page names them: the first few, when it reaches a category's shops.
  const all = [...exact, ...alternatives];
  const ids = row.category_id === null ? all : await firstByTitle(tx, row.id, own, NAMED.lead);
  const rows = await tx<{ id: string; condition: "new" | "used"; published: VersionJson | null }[]>`
    SELECT p.id, p.condition, published.version AS published
    FROM app.branch_product p
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    WHERE p.id = ANY (${ids}::text[])
    ORDER BY p.variant_id COLLATE "C", p.condition, p.id COLLATE "C"`;
  const alternative = new Set(alternatives);
  const registrations = [
    ...rows.filter((match) => !alternative.has(match.id)),
    ...rows.filter((match) => alternative.has(match.id)),
  ].map((match): Match => {
    if (match.published === null) throw new Error("offer-guidance: a matched registration without a published version");
    const title = contentOf(match.published).title;
    return { id: match.id, title, condition: match.condition, alternative: alternative.has(match.id) };
  });
  return {
    row,
    facts: {
      quantity: row.quantity,
      expiresUs: BigInt(row.expires_us),
      warrantyRequired: row.warranty === "required",
      // The ones its page names first: a step offers the first ten to choose among.
      matches: [...new Set([...ids, ...all])],
      requirementKeys: row.requirements.map((requirement) => requirement.key),
    },
    registrations,
  };
}

/** The session's lead, which every offer session has (0042's `ai_session_lead`). */
function leadOf(row: OfferRow): { readonly branchId: string; readonly intentId: string; readonly revision: number } {
  if (row.branch_id === null || row.lead_intent_id === null || row.lead_revision === null) {
    throw new Error("offer-guidance: a private offer's session without its branch or lead");
  }
  return { branchId: row.branch_id, intentId: row.lead_intent_id, revision: row.lead_revision };
}

// ---- The answer.

const sourcedOf = (value: { readonly source: string; readonly confirmation_required: boolean }) => ({
  source: value.source,
  confirmation_required: value.confirmation_required,
});

/**
 * The contract's OfferGuidance, for its maker alone (T9): the branch, the lead's request and the revision
 * the session answers, and the draft, each value with its source. No budget, buyer or other shop's data is
 * read for it (T8, T10).
 */
async function sessionOf(tx: postgres.TransactionSql, row: OfferRow, now: ServerNow): Promise<Record<string, unknown>> {
  const lead = leadOf(row);
  const branch = await branchRef(tx, lead.branchId);
  if (branch === undefined) throw new Error("offer-guidance: a session's branch isn't there");
  const draft = row.terms;
  const status = statusAt(row, now);
  const open = !(ENDED as readonly string[]).includes(status);
  const reading = open && (await understandingNow(tx, row.id, now));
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
    intent_id: lead.intentId,
    intent_revision: lead.revision,
    draft: {
      ...(draft.registration_id === undefined
        ? {}
        : { registration_id: { value: draft.registration_id.value, ...sourcedOf(draft.registration_id) } }),
      ...(draft.unit_price_xof === undefined
        ? {}
        : { unit_price_xof: { value: draft.unit_price_xof.value, ...sourcedOf(draft.unit_price_xof) } }),
      ...(draft.warranty_months === undefined
        ? {}
        : { warranty_months: { value: draft.warranty_months.value, ...sourcedOf(draft.warranty_months) } }),
      ...(draft.valid_until === undefined
        ? {}
        : {
            valid_until: {
              value: contractInstant(BigInt(draft.valid_until.value)),
              ...sourcedOf(draft.valid_until),
            },
          }),
    },
  };
}

const ok = (value: Record<string, unknown>, now: ServerNow): Outcome => ({
  ok: { status: 201, audience: "branch", schema: "OfferGuidance", value, now },
});

// ---- The operations.

/**
 * A shop's new session on the path's lead (createOfferGuidance; M06; ai §7.2), under its key, for its staff
 * holding `answer_requests`, at the request's current revision: a request the branch can't read NOT_FOUND
 * (T7, T65), one that ended for it STATE_CONFLICT (FQ69), then AI_UNAVAILABLE before anything is kept with
 * `ai_merchant_guidance` off or the month's inference stopped (T69), so M06's form works as built. Each
 * account makes at most `guidance_sessions`' sessions in its window, whatever their mode (FQ100): refused
 * RATE_LIMITED before the command, a committed key's replay never limited.
 */
export async function createOfferGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, intent_id: intentId } = request.params as { branch_id: string; intent_id: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => mayAtOffer(deps, tx, request, { branchId, sessionId: null, intentId }));
  if (before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createOfferGuidance",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx: postgres.TransactionSql, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      const sessionId = typeof made === "string" ? made : null;
      return mayAtOffer(deps, tx, request, { branchId, sessionId, intentId });
    },
  };
  const turn = await turnAt(deps, receipt.callerId, ["guidance_sessions"], receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    const who = await offerPolicy(deps, tx, request, { branchId, sessionId: null, intentId }, "answer", true);
    if ("refusal" in who) return who;
    const now = who.now;
    if (!(await available(tx, SWITCH, now))) return { refusal: "AI_UNAVAILABLE" };
    const [current] = await intentRows(tx, tx`i.id = ${intentId}`);
    if (current === undefined) throw new Error("offer-guidance: a lead just held isn't there");
    const lead = await leadAt(tx, branchId, intentId, current.revision);
    const draft = firstDraft();
    const step = nextOfferStep(draft, lead.facts);
    const prompt = ACTIVE_PROMPTS.find((each) => each.mode === MODE);
    if (prompt === undefined) throw new Error("offer-guidance: no prompt version for the mode");
    const id = newId("aig");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.ai_session (id, user_id, mode, branch_id, lead_intent_id, lead_revision, status, version, terms,
                                  step, candidates, extra_zone_ids, messages_left, prompt_version, response_version,
                                  created_at, updated_at, expires_at)
      VALUES (${id}, ${who.person.userId}, ${MODE}, ${branchId}, ${intentId}, ${current.revision},
              ${offerStatusOf(draft, true)}, 1, ${tx.json(toJson(draft))}, ${tx.json(toJson(step))}, '[]'::jsonb,
              '{}'::text[], ${MESSAGES}, ${prompt.promptVersion}, ${prompt.responseVersion}, ${at}, ${at},
              ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)})`;
    const [row] = await sessionRows(tx, id, false);
    if (row === undefined) throw new Error("offer-guidance: a session just made isn't there");
    return ok(await sessionOf(tx, row, now), now);
  });
}

/** One session, for its maker (getOfferGuidance; M06 / Reprise): as it stands, no model call. */
export async function getOfferGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, guidance_id: sessionId } = request.params as { branch_id: string; guidance_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await offerPolicy(deps, tx, request, { branchId, sessionId, intentId: null }, "read", false);
    if ("refusal" in who) return who;
    const [row] = await sessionRows(tx, sessionId, false);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    return { value: await sessionOf(tx, row, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "OfferGuidance", answer.value);
}

/** The status after a step: an explanation awaits the shop, whatever the draft holds (the contract's example). */
const statusAfter = (step: Step, draft: Draft): string =>
  step.component === "explain" || step.component === "manual" ? "awaiting_clarification" : offerStatusOf(draft, false);

/**
 * Values chosen, typed or confirmed on M06's form (answerOfferGuidance; ai §4.2), under the tap's key and
 * `If-Match`, with no model call and the AI switch on or off (T69): a stale version VERSION_CONFLICT with
 * `current_version`; expired SESSION_EXPIRED; ended STATE_CONFLICT; then each value against the lead
 * (./ai/offer.ts `appliedOffer`), INVALID_REQUEST naming the first that doesn't fit, the validity against
 * the server's clock read after the locks (T1).
 */
export async function answerOfferGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as {
    readonly registration_id?: string;
    readonly unit_price_xof?: number;
    readonly warranty_months?: number;
    readonly valid_until?: string;
  };
  const expected = ifMatch(request.headers["if-match"]);
  const { sessionId, policy } = placeOf(deps, request, "answer");
  const command = { operationId: "answerOfferGuidance", sessionId, policy, limited: null };
  return sessionCommand<Draft, never>(deps, request, reply, command, async (tx, row, now) => {
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
    const status = statusAt(row, now);
    if (status === "expired") return { refusal: "SESSION_EXPIRED" };
    if ((ENDED as readonly string[]).includes(status)) return { refusal: "STATE_CONFLICT" };
    let validUntil: bigint | undefined;
    if (body.valid_until !== undefined) {
      const parsed = requestedInstant(body.valid_until);
      if (parsed === null) return { refusal: "INVALID_REQUEST", facts: { param: "valid_until" } };
      validUntil = parsed;
    }
    const tap: OfferAnswer = {
      ...(body.registration_id === undefined ? {} : { registration_id: body.registration_id }),
      ...(body.unit_price_xof === undefined ? {} : { unit_price_xof: body.unit_price_xof }),
      ...(body.warranty_months === undefined ? {} : { warranty_months: body.warranty_months }),
      ...(validUntil === undefined ? {} : { valid_until: validUntil }),
    };
    const { branchId, intentId, revision } = leadOf(row);
    const lead = await leadAt(tx, branchId, intentId, revision);
    const draft = appliedOffer(row.terms, tap, lead.facts, now.epochMicroseconds);
    if ("refusal" in draft) return draft;
    const step = nextOfferStep(draft, lead.facts);
    const after = await written(tx, row, now, { status: statusAfter(step, draft), terms: draft, step });
    return ok(await sessionOf(tx, after, now), now);
  });
}

/**
 * The maker ends the session (discardOfferGuidance; M06 closing, a branch switch, sign-out, a lead ended or
 * revised), under its key, with no `If-Match`, while the branch can read the lead: `discarded`; one already
 * discarded, expired or failed answers as it is. A shop's session never completes.
 */
export async function discardOfferGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request, "read");
  const command = { operationId: "discardOfferGuidance", sessionId, policy, limited: null };
  return sessionCommand<Draft, never>(deps, request, reply, command, async (tx, row, now) => {
    const status = statusAt(row, now);
    // A shop's session never completes (0042's `ai_session_shop_ends`): kept as the buyer's discard answers it.
    if (status === "completed") return { refusal: "STATE_CONFLICT" };
    if ((ENDED as readonly string[]).includes(status)) return ok(await sessionOf(tx, row, now), now);
    const after = await written(tx, row, now, { status: "discarded" });
    return ok(await sessionOf(tx, after, now), now);
  });
}

// ---- The shop's words (sendOfferGuidanceMessage; M06; docs/plans/stage-2a-merchant.md section 4).

/**
 * The private offer's context (./ai/prompts.ts `offerContextOf`, T68): the lead at the session's revision as
 * `getLead` shows it (its product's title, requirements, condition, warranty asked, quantity, revision and
 * expiry), the branch's matching registrations by id, title and condition, the draft and the words, cleaned
 * there. Never the budget, the buyer, the description, the photos or another branch's offer.
 */
async function contextFor(
  tx: postgres.TransactionSql,
  row: OfferRow,
  words: string,
): Promise<{ readonly context: string; readonly heard: null }> {
  const { branchId, intentId, revision } = leadOf(row);
  const lead = await leadAt(tx, branchId, intentId, revision);
  return {
    context: offerContextOf({
      lead: {
        // A product in the buyer's own words is named to the model by its category alone (T68).
        title: lead.row.product === null ? (lead.row.category_name ?? "") : contentOf(lead.row.product).title,
        requirements: requirementsOf(lead.row).map((requirement) => ({
          key: String(requirement["key"]),
          label: String(requirement["label"]),
          display: String(requirement["display"]),
          importance: String(requirement["importance"]),
        })),
        condition: lead.row.condition,
        warranty: lead.row.warranty,
        quantity: lead.row.quantity,
        revision: lead.row.revision,
        expiresAt: contractInstant(BigInt(lead.row.expires_us)),
      },
      registrations: lead.registrations,
      draft: row.terms,
      words,
    }),
    heard: null,
  };
}

/**
 * The answer's merge (step 3 of a message, under the pipeline's locks, the request held after the account's
 * model call: `afterCall`): the lead at the session's revision, the server's clock read after the locks for
 * the validity (`now`, T1), the merge (./ai/offer.ts `interpretedOffer`) and the step.
 */
async function mergeWords(
  tx: postgres.TransactionSql,
  row: OfferRow,
  said: OfferInterpretation,
  _heard: null,
  spoken: boolean,
  now: ServerNow,
) {
  const { branchId, intentId, revision } = leadOf(row);
  const lead = await leadAt(tx, branchId, intentId, revision);
  const merged = interpretedOffer(row.terms, said, lead.facts, now.epochMicroseconds, spoken);
  const understood = saysSomething(said) || said.explain !== undefined;
  const step = stepAfterOfferWords(merged, said, lead.facts, understood);
  return { status: statusAfter(step, merged.draft), terms: merged.draft, step };
}

/** The private offer's mode, as the pipeline reads it: no turn at the counted reads, since nothing is counted (T73). */
const WORDS: MessageMode<Draft, never, OfferInterpretation, null> = {
  mode: MODE,
  operationId: "sendOfferGuidanceMessage",
  switchKey: SWITCH,
  turns: [],
  // Its context searches nothing: the words reach no embedding model (T68).
  embeds: false,
  context: contextFor,
  validate: validatedOffer,
  merge: mergeWords,
  // The pipeline asks this only of the manual step a failed validation leads to, which awaits the shop.
  statusOf: (_step, first) => (first ? "created" : "awaiting_clarification"),
  answer: async (tx, _deps, row, now) => ok(await sessionOf(tx, row, now), now),
};

/**
 * The shop's words (sendOfferGuidanceMessage; M06), under the message's key and `If-Match`, for the
 * session's maker alone, while the lead is open at the session's revision, through the shared pipeline: the
 * lease, the call with no transaction open, the merge, each call charged last (ADR-061).
 */
export async function sendOfferGuidanceMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request, "message");
  return sendGuidanceMessage(deps, request, reply, sessionId, WORDS, policy);
}
