// What's new on a buyer's requests since they last had their offers and threads on their page (B08 /
// Nouvelle offre; spec §3's "unread offers"; T1, T7, T8, T9, T13, T54, T66; docs/plans/stage-2-request-news.md):
// counted for « Recherches » (./intents.ts listMyIntents) and marked by the buyer's own command
// (markIntentSeen), never by a read.
//
// A new offer is one the buyer could reserve now (its request active, the offer active and within the budget
// now) at a version they haven't had: revised, when they had an earlier one. One above the budget is never
// listed, so it's never marked and never told apart: it counts as new once the buyer can see it, whether its
// shop lowered it or the buyer raised the budget (T8). A new message is a shop's, not hidden by Studio, later
// than the newest message the buyer had in its thread. The marks (db/migrations/0048_request_news.sql) are the
// buyer's alone: no shop's answer, event or log says that something was read.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { project } from "./authz/projections.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { branchOf } from "./offers.ts";
import { buyerState, offerRows, stillAnswering, withinBudget } from "./offer-states.ts";
import { allowed, type Refused } from "./pro.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

/** The contract's BranchRef. */
type Branch = ReturnType<typeof branchOf>;

/** The contract's IntentNews. */
export interface IntentNews {
  offers?: { count: number; revised: number; branch?: Branch };
  messages?: { count: number; branch?: Branch; thread_id?: string };
}

/** The branch all of `branches` are, if they are one. */
function onlyBranch(branches: readonly Branch[]): { branch: Branch } | Record<string, never> {
  const [first] = branches;
  return first !== undefined && branches.every((branch) => branch.id === first.id) ? { branch: first } : {};
}

function grouped<T extends { readonly intent_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.intent_id);
    if (group === undefined) groups.set(row.intent_id, [row]);
    else group.push(row);
  }
  return groups;
}

/** The new offers of `intentIds`' buyer at `now`, by request id. */
async function newOffers(
  tx: postgres.TransactionSql,
  intentIds: readonly string[],
  now: ServerNow,
): Promise<Map<string, IntentNews["offers"]>> {
  // First what the marks and the budget leave on the requests active now (T1: past its hold, a reserved one
  // is again, whatever the release has done), so that states are read for these alone.
  const unread = await tx<{ id: string; seen: boolean }[]>`
    SELECT o.id, s.version IS NOT NULL AS seen
    FROM app.offer o
    JOIN app.offer_version v ON v.offer_id = o.id AND v.version = o.version
    JOIN app.intent i ON i.id = o.intent_id
    LEFT JOIN app.offer_seen s ON s.offer_id = o.id
    WHERE o.intent_id = ANY (${[...intentIds]}::text[]) AND o.state = 'sent'
      AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${pgInstant(now.epochMicroseconds)}) = 'active'
      AND v.total_xof <= i.max_total_xof AND o.version > coalesce(s.version, 0)
  `;
  if (unread.length === 0) return new Map();
  const seen = new Map(unread.map((row) => [row.id, row.seen]));
  const rows = (await offerRows(tx, tx`o.id = ANY (${[...seen.keys()]}::text[])`, now, { budget: true })).filter(
    withinBudget,
  );
  // The predicate last, for those that everything else leaves active.
  const candidates = rows.filter((row) => buyerState(row, now, true) === "active");
  const answering = await stillAnswering(tx, candidates);
  const active = candidates.filter((row) => answering.has(row.id));
  return new Map(
    [...grouped(active)].map(([intentId, offers]) => [
      intentId,
      {
        count: offers.length,
        revised: offers.filter((offer) => seen.get(offer.id) === true).length,
        ...onlyBranch(offers.map(branchOf)),
      },
    ]),
  );
}

/** The new messages of `intentIds`' buyer, by request id. */
async function newMessages(
  tx: postgres.TransactionSql,
  intentIds: readonly string[],
): Promise<Map<string, IntentNews["messages"]>> {
  const threads = await tx<
    {
      intent_id: string;
      id: string;
      branch_id: string;
      merchant_id: string;
      branch_name: string;
      zone_id: string;
      zone_name: string;
      messages: number;
    }[]
  >`
    SELECT t.intent_id, t.id, t.branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id,
           z.name AS zone_name, unread.messages
    FROM app.thread t
    JOIN app.branch b ON b.id = t.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN app.thread_seen s ON s.thread_id = t.id
    JOIN LATERAL (SELECT pg_catalog.count(*)::int4 AS messages
                  FROM app.thread_message m
                  WHERE m.thread_id = t.id AND m.author = 'branch' AND m.hidden_at IS NULL
                    AND (s.seen_until IS NULL OR m.sent_at > s.seen_until)) unread ON unread.messages > 0
    WHERE t.intent_id = ANY (${[...intentIds]}::text[])
  `;
  return new Map(
    [...grouped(threads)].map(([intentId, unread]) => [
      intentId,
      {
        count: unread.reduce((sum, thread) => sum + thread.messages, 0),
        // One thread per request and branch (spec §5), so one branch is one thread.
        ...onlyBranch(unread.map(branchOf)),
        ...(unread.length === 1 && unread[0] !== undefined ? { thread_id: unread[0].id } : {}),
      },
    ]),
  );
}

/** What's new on each of `intentIds`, their buyer's own, at `now`; no entry for one with nothing new. */
export async function newsOf(
  tx: postgres.TransactionSql,
  intentIds: readonly string[],
  now: ServerNow,
): Promise<Map<string, IntentNews>> {
  if (intentIds.length === 0) return new Map();
  const offers = await newOffers(tx, intentIds, now);
  const messages = await newMessages(tx, intentIds);
  const news = new Map<string, IntentNews>();
  for (const id of new Set([...offers.keys(), ...messages.keys()])) {
    const [ofOffers, ofMessages] = [offers.get(id), messages.get(id)];
    news.set(id, {
      ...(ofOffers === undefined ? {} : { offers: ofOffers }),
      ...(ofMessages === undefined ? {} : { messages: ofMessages }),
    });
  }
  return news;
}

/** The request's buyer at the server's time; anyone else, or a missing request, NOT_FOUND (T7). */
async function asBuyer(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  intentId: string,
): Promise<{ readonly now: ServerNow } | Refused> {
  const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.intent WHERE id = ${intentId}`;
  const who = await allowed(
    deps,
    tx,
    request,
    row === undefined ? { action: "app.call" } : { action: "intent.own", buyerId: row.user_id },
    false,
  );
  if ("refusal" in who) return who;
  return row === undefined ? { refusal: "NOT_FOUND" } : { now: who.now };
}

/**
 * Marks what was on the buyer's page (markIntentSeen; B08, B09), with a key (T54): the offers named at the
 * versions shown, and a thread up to the shop's message named: one of the buyer's own marks nothing, since a
 * page can show it before a shop's earlier one. Only an offer the buyer can read now is marked, its current
 * total within the budget, whichever version is named, so no later count tells whether an older one was above
 * it (T8); nothing says what was left out (T7). A mark only moves forward, so a page sent late, or another
 * phone's, undoes nothing. The marks are taken in one order, the offers', then the thread's (T24, ADR-068).
 * What's still new is read once they are kept, for a repeat of the key as for its first answer, and never
 * stored: the answer first given could name a shop whose offer has since gone above the budget (T8).
 */
export async function markIntentSeen(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const body = request.body as { offers?: { offer_id: string; version: number }[]; message_id?: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the request learns nothing from the header (T7).
    const who = await deps.sql.begin((tx) => asBuyer(deps, tx, request, intentId));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "markIntentSeen",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const who = await asBuyer(deps, tx, request, intentId);
      return "refusal" in who ? who : undefined;
    },
  };
  const marks = async (tx: postgres.TransactionSql): Promise<Outcome> => {
    const who = await asBuyer(deps, tx, request, intentId);
    if ("refusal" in who) return who;
    const offers = body.offers ?? [];
    if (offers.length > 0) {
      await tx`
        INSERT INTO app.offer_seen (offer_id, version)
        SELECT v.offer_id, max(v.version)
        FROM unnest(${offers.map((offer) => offer.offer_id)}::text[], ${offers.map((offer) => offer.version)}::int4[])
          AS shown (offer_id, version)
        JOIN app.offer o ON o.id = shown.offer_id AND o.intent_id = ${intentId}
        JOIN app.offer_version v ON v.offer_id = o.id AND v.version = shown.version
        JOIN app.offer_version latest ON latest.offer_id = o.id AND latest.version = o.version
        JOIN app.intent i ON i.id = o.intent_id AND latest.total_xof <= i.max_total_xof
        GROUP BY v.offer_id
        ORDER BY v.offer_id COLLATE "C"
        ON CONFLICT (offer_id) DO UPDATE SET version = EXCLUDED.version
        WHERE EXCLUDED.version > offer_seen.version
      `;
    }
    if (body.message_id !== undefined) {
      await tx`
        INSERT INTO app.thread_seen (thread_id, seen_until)
        SELECT m.thread_id, m.sent_at
        FROM app.thread_message m JOIN app.thread t ON t.id = m.thread_id AND t.intent_id = ${intentId}
        WHERE m.id = ${body.message_id} AND m.author = 'branch'
        ON CONFLICT (thread_id) DO UPDATE SET seen_until = EXCLUDED.seen_until
        WHERE EXCLUDED.seen_until > thread_seen.seen_until
      `;
    }
    const value = { server_time: contractInstant(who.now.epochMicroseconds) };
    return { ok: { status: 201, audience: "self", schema: "SeenMarked", value, now: who.now } };
  };
  return runCommand(deps, reply, receipt, marks, () =>
    deps.sql.begin(async (tx) => {
      const now = await deps.clock.sample(tx);
      const news = (await newsOf(tx, [intentId], now)).get(intentId);
      return project("self", "SeenMarked", {
        ...(news === undefined ? {} : { news }),
        server_time: contractInstant(now.epochMicroseconds),
      });
    }),
  );
}
