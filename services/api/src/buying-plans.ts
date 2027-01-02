// Plans d'achat (the contract's createBuyingPlan, getBuyingPlan, getMyBuyingPlan, setBuyingPlanMembership,
// leaveBuyingPlan and closeBuyingPlan; B32, B33, W04; spec §7, §8, §29; P01, P04, P05; T1, T6, T7, T12, T18, T19, T24,
// T29, T54, T55, T64; ADR-110 to ADR-112; FQ178 to FQ183; docs/plans/stage-7-api.md sections 2 to 7).
//
// Somebody starts a plan for a product, at a price they hope for, in zones of their city, and is the first who wants it.
// Others join for free, each with their own zones among the plan's. Nothing here holds money, stock or a place, and
// nothing is sent to a shop. What a plan shows is ./buying-plan-view.ts's, and who may read one is
// ./authz/buying-plans.ts's.
//
// Locks (T24, ADR-112): the geography's and the switches', shared, where a command depends on them; the account, for the
// limits of someone who starts one; the plan, shared by those who join, taken whole by its closure; its member; then the
// product's rows. The clock is read after them all (T1).

import { holdsLink, holdsPhoneNumber } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { buyingPlanPublic, buyingPlanSeenBy } from "./authz/buying-plans.ts";
import { atOneTime } from "./authz/prices.ts";
import { buyingPlanOf, myBuyingPlanOf, planRows, plansOpenIn, type PlanDetail } from "./buying-plan-view.ts";
import { valueDisplay, type ValueInput } from "./catalog-entry-rules.ts";
import { mainImage } from "./catalog-images.ts";
import {
  idempotencyKey,
  ifMatch,
  lockGeography,
  lockSwitches,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { askedOf, namedProduct, type Condition, type Named, type ProductInput } from "./intent-terms.ts";
import { allowed, type Refused } from "./pro.ts";
import { secondsLeft, takeRead } from "./read-limits.ts";
import { callerId } from "./reservations.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

const DAY_US = 86_400_000_000n;
/** How long a plan lasts (FQ178; db/migrations/0120). */
const LIFE_US = 30n * DAY_US;
/** What one person may start (FQ179): in any twenty-four hours, and open at once; one for the same product. */
const MOST_IN_A_DAY = 3;
const MOST_OPEN = 5;

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });
const ZONE_CLOSED: Refused = { refusal: "ZONE_NOT_ACTIVE", facts: { param: "zone_ids" } };

// ---- Reading one.

/** The plan `rest` selects, as it stands at one time of the clock, `first` or the next (T1), with what's `userId`'s. */
async function planAt(
  deps: Deps,
  tx: Tx,
  rest: postgres.PendingQuery<postgres.Row[]>,
  first: ServerNow,
  userId?: string,
) {
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const [row] = await planRows(tx, rest, at, userId ?? null);
    return { row, ahead: row?.ahead === true };
  });
  return answer.row === undefined ? undefined : { row: answer.row, now };
}

/** A plan's page (getBuyingPlan; B33 for a guest, W04; public): one that ended too (T16). None to read, NOT_FOUND (T7). */
export async function getBuyingPlan(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const page = await deps.sql.begin(async (tx) =>
    planAt(deps, tx, tx`b.id = ${id} AND ${buyingPlanPublic(tx, tx`b.state`)}`, await deps.clock.sample(tx)),
  );
  if (page === undefined) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "everyone", "BuyingPlan", buyingPlanOf(page.row, deps, page.now));
}

/** The plan as `userId` reads it, if they may (`buyingPlanSeenBy`). */
async function mine(deps: Deps, tx: Tx, id: string, userId: string, first: ServerNow) {
  const seen = buyingPlanSeenBy(tx, { id: tx`b.id`, state: tx`b.state` }, userId);
  const page = await planAt(deps, tx, tx`b.id = ${id} AND ${seen}`, first, userId);
  return page === undefined ? undefined : { value: myBuyingPlanOf(page.row, userId, deps, page.now), now: page.now };
}

/** The same plan for someone signed in, in it or not (getMyBuyingPlan; B33, B34): with their own zones in it, alone (T12). */
export async function getMyBuyingPlan(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    return (await mine(deps, tx, id, who.person.userId, who.now)) ?? NOT_FOUND;
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "self", "MyBuyingPlan", answer.value);
}

/** What a command answers: the plan as its caller reads it once it's done. */
async function answered(deps: Deps, tx: Tx, id: string, userId: string, now: ServerNow, status: 200 | 201) {
  const page = await mine(deps, tx, id, userId, now);
  if (page === undefined) throw new Error("buying-plans: a plan went missing in its own transaction");
  return { ok: { status, audience: "self", schema: "MyBuyingPlan", value: page.value, now: page.now } } as const;
}

// ---- Starting one.

interface CreateBody {
  readonly product: ProductInput;
  readonly details: readonly ValueInput[];
  readonly condition: Condition;
  readonly desired_xof: number;
  readonly zone_ids: readonly string[];
  readonly creator_name: string;
}

/**
 * What the product must be, as a plan keeps it: for a family, what a request on it would take (T64); for an exact variant,
 * nothing. Everyone reads it, so a number long enough to be somebody's is refused, as in the name (T13).
 */
function detailsIn(named: Named, given: readonly ValueInput[]): PlanDetail[] | Refused {
  if (named.kind === "variant") return given.length === 0 ? [] : invalid("details");
  const asked = askedOf(
    named,
    given.map((value) => ({ ...value, importance: "required", source: "explicit" })),
  );
  if ("refusal" in asked) return invalid("details");
  const reaches = named.version.schema.some((attribute) =>
    given.some(
      (value) =>
        value.key === attribute.key &&
        value.type === "number" &&
        [String(value.value), valueDisplay(attribute, value)].some(holdsPhoneNumber),
    ),
  );
  if (reaches) return invalid("details");
  return asked.requirements.map((one): PlanDetail => {
    if (one.type === "choice") return { type: one.type, key: one.key, value: one.value };
    if (one.type === "boolean") return { type: one.type, key: one.key, value: one.value };
    return { type: one.type, key: one.key, value: one.value, comparison: one.comparison };
  });
}

/**
 * Whether the account, locked, may start one more at `now`, for the product `entryId` (FQ179): none while one of theirs is
 * open for the same product as it reads now, a merged variant as what it became; none with five open; none with three
 * started in the last twenty-four hours, whatever became of them. The first that stands says which.
 */
async function roomFor(tx: Tx, userId: string, entryId: string, now: ServerNow): Promise<Refused | null> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ same: string | null; open: number; third_us: string | null }[]>`
    WITH mine AS (
      SELECT b.id, b.entry_id, b.started_at, app.buying_plan_state(b.state, b.ends_at, ${at}) = 'open' AS open
      FROM app.buying_plan b WHERE b.creator_id = ${userId}
    )
    SELECT (SELECT m.id FROM mine m
            WHERE m.open AND COALESCE(app.variant_now(m.entry_id), m.entry_id) = ${entryId} LIMIT 1) AS same,
           (SELECT pg_catalog.count(*)::int4 FROM mine m WHERE m.open) AS open,
           (SELECT (EXTRACT(EPOCH FROM m.started_at) * 1000000)::int8::text FROM mine m
            WHERE m.started_at > ${pgInstant(now.epochMicroseconds - DAY_US)}
            ORDER BY m.started_at DESC OFFSET ${MOST_IN_A_DAY - 1} LIMIT 1) AS third_us`;
  if (row === undefined) throw new Error("buying-plans: no answer on the limits");
  if (row.same !== null) return { refusal: "BUYING_PLAN_LIMIT", facts: { buying_plan_id: row.same } };
  if (row.open >= MOST_OPEN) return { refusal: "BUYING_PLAN_LIMIT" };
  const third = fromMicros(row.third_us);
  if (third === null) return null;
  const wait = secondsLeft(third + DAY_US, now.epochMicroseconds, Number(DAY_US / 1000n));
  return { refusal: "BUYING_PLAN_LIMIT", facts: { retry_after_seconds: wait } };
}

/** The product's rows, shared (T24: a variant before the catalog's entries), so its plan names what it is as it commits. */
async function shareProduct(tx: Tx, entryId: string): Promise<void> {
  await tx`SELECT 1 FROM app.variant WHERE id = ${entryId} FOR SHARE`;
  await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${entryId} FOR SHARE`;
}

/** A command under its key (T54); without one, the policy's refusal comes before the header's (T7). */
async function keyed(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  mayReplay: (tx: Tx) => Promise<Refusing>,
  body: (tx: Tx) => Promise<Outcome>,
): Promise<FastifyReply> {
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = (await deps.sql.begin(mayReplay)) ?? invalid("Idempotency-Key");
    return problem(reply, refused.refusal, refused.facts);
  }
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay,
  };
  return runCommand(deps, reply, receipt, body);
}

/** Whoever is signed in to the app, or the refusal. */
const signedIn = (deps: Deps, tx: Tx, request: FastifyRequest) =>
  allowed(deps, tx, request, { action: "app.call" }, false);

/**
 * « Publier le Plan d'achat » (createBuyingPlan; B32; P01, P05): everyone reads it at once, and its creator is the first
 * who wants it, in each of its zones. Checked in this order: the product, published, at the version read, with a photo
 * Studio approved (FQ67); what it must be; the name, as their account has it now, holding no way to reach them (T12,
 * T13); the zones, open and in their city (T18); the city's switch; then what one person may start (`roomFor`). Nothing
 * is copied from a request (T8), and no shop is told.
 */
export async function createBuyingPlan(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as CreateBody;
  return keyed(
    deps,
    request,
    reply,
    "createBuyingPlan",
    // The plan is the caller's own, and they're in it for good.
    async (tx) => {
      const who = await signedIn(deps, tx, request);
      return "refusal" in who ? who : undefined;
    },
    async (tx) => {
      await lockGeography(tx, "shared");
      await lockSwitches(tx, "shared");
      await tx`SELECT 1 FROM app.app_user WHERE id = ${callerId(request)} FOR NO KEY UPDATE`;
      await shareProduct(tx, body.product.entry_id);
      const who = await signedIn(deps, tx, request);
      if ("refusal" in who) return who;
      const { userId } = who.person;
      const named = await namedProduct(tx, body.product);
      if ("refusal" in named) return named;
      if (mainImage(named.version) === null) return { refusal: "STATE_CONFLICT", facts: { param: "product" } };
      const details = detailsIn(named, body.details);
      if ("refusal" in details) return details;
      const [account] = await tx<{ display_name: string | null; locality_id: string | null; open: boolean }[]>`
        SELECT u.display_name, u.locality_id, ${plansOpenIn(tx, tx`u.locality_id`)} AS open
        FROM app.app_user u WHERE u.id = ${userId}`;
      const name = body.creator_name;
      if (account?.display_name !== name || holdsPhoneNumber(name) || holdsLink(name)) return invalid("creator_name");
      const zones = await tx<{ id: string }[]>`
        SELECT z.id FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
        WHERE z.id = ANY(${body.zone_ids as string[]}) AND z.locality_id = ${account.locality_id} AND z.active AND l.active`;
      if (zones.length !== body.zone_ids.length || account.locality_id === null) return ZONE_CLOSED;
      if (!account.open) return CONFLICT;
      const full = await roomFor(tx, userId, named.entryId, who.now);
      if (full !== null) return full;

      const now = who.now.epochMicroseconds;
      const at = pgInstant(now);
      const id = newId("pa");
      await tx`
        INSERT INTO app.buying_plan (id, creator_id, creator_name, locality_id, entry_id, entry_version, details, condition,
                                     desired_xof, started_at, ends_at, state)
        VALUES (${id}, ${userId}, ${name}, ${account.locality_id}, ${named.entryId}, ${named.version.number},
                ${tx.json(details)}, ${body.condition}, ${body.desired_xof}, ${at}, ${pgInstant(now + LIFE_US)}, 'open')`;
      await tx`
        INSERT INTO app.buying_plan_zone (buying_plan_id, zone_id, locality_id, position)
        SELECT ${id}, chosen.id, ${account.locality_id}, chosen.place - 1
        FROM pg_catalog.unnest(${body.zone_ids as string[]}::text[]) WITH ORDINALITY AS chosen (id, place)`;
      await tx`
        INSERT INTO app.buying_plan_member (buying_plan_id, user_id, joined_at, version, changed_at)
        VALUES (${id}, ${userId}, ${at}, 2, ${at})`;
      await collectIn(tx, id, userId, body.zone_ids);
      await outbox(tx, {
        type: "buying_plan.started",
        aggregateType: "buying_plan",
        aggregateId: id,
        aggregateVersion: 1,
        requestId: request.id,
        now: who.now,
        payload: { buying_plan_id: id },
      });
      return answered(deps, tx, id, userId, who.now, 201);
    },
  );
}

/** Writes where a member can collect, who has none there. */
const collectIn = (tx: Tx, id: string, userId: string, zoneIds: readonly string[]) => tx`
  INSERT INTO app.buying_plan_member_zone (buying_plan_id, user_id, zone_id)
  SELECT ${id}, ${userId}, chosen.id FROM pg_catalog.unnest(${zoneIds as string[]}::text[]) AS chosen (id)`;

// ---- Being in one.

/**
 * The account's turn at joining, changing zones or leaving (`buying_plan_members`), in a transaction of its own, before
 * anything is looked up (./read-limits.ts).
 */
const memberTurn = (deps: Deps, request: FastifyRequest): Promise<Refusing> =>
  deps.sql.begin(async (tx) => {
    const who = await signedIn(deps, tx, request);
    if ("refusal" in who) return who;
    const turn = await takeRead(deps, tx, who.person.userId, "buying_plan_members");
    return "refusal" in turn ? turn : undefined;
  });

interface Standing {
  readonly creator_id: string;
  readonly removed: boolean;
  /** Their row in it, if they ever joined: its version, whether they're in, and their zones, closed ones too. */
  readonly version: number | null;
  readonly joined: boolean;
}

/** Where the caller stands with the plan `id`, their own row locked; undefined for a plan they can't read (T7). */
async function standing(tx: Tx, id: string, userId: string): Promise<Standing | undefined> {
  const [member] = await tx<{ version: number; joined: boolean }[]>`
    SELECT version, left_at IS NULL AS joined FROM app.buying_plan_member
    WHERE buying_plan_id = ${id} AND user_id = ${userId} FOR UPDATE`;
  const [plan] = await tx<{ creator_id: string; removed: boolean }[]>`
    SELECT b.creator_id, b.state = 'removed' AS removed FROM app.buying_plan b
    WHERE b.id = ${id} AND ${buyingPlanSeenBy(tx, { id: tx`b.id`, state: tx`b.state` }, userId)}`;
  if (plan === undefined) return undefined;
  return { ...plan, version: member?.version ?? null, joined: member?.joined === true };
}

const stale = (at: Standing): Refused => ({
  refusal: "VERSION_CONFLICT",
  facts: { current_version: at.version ?? 1 },
});

/** Whether the two lists of ids, each once in its own, are the same. */
const sameZones = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((id) => other.includes(id));

/**
 * « Rejoindre le plan » and « Modifier » (setBuyingPlanMembership; B33; T18, T29): in the plan with these zones and no
 * others. In this order: a plan the caller can't read, NOT_FOUND; its creator, whose zones are the plan's, STATE_CONFLICT;
 * one Mon Bro removed, the same; a zone that isn't the plan's, INVALID_REQUEST; the zones they have already, nothing
 * changes, whatever the version, nor for those of them that are open, which is all they read, sent again with an older
 * one; otherwise an older version, VERSION_CONFLICT; joining one that takes nobody, STATE_CONFLICT; a zone closed since,
 * ZONE_NOT_ACTIVE. Someone in it changes their zones once it ended too, since its offers go on.
 */
export async function setBuyingPlanMembership(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const { zone_ids: zoneIds } = request.body as { zone_ids: string[] };
  const expected = ifMatch(request.headers["if-match"]);
  const turn = await memberTurn(deps, request);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const userId = callerId(request);
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR SHARE`;
    // Two phones that join for the first time meet on the one row they can have: the second waits for the first's, then
    // is judged again with it there.
    for (let tries = 0; tries < 2; tries += 1) {
      const at = await standing(tx, id, userId);
      const who = await signedIn(deps, tx, request);
      if ("refusal" in who) return who;
      if (at === undefined) return NOT_FOUND;
      if (expected === undefined) return invalid("If-Match");
      if (at.creator_id === userId || at.removed) return CONFLICT;
      const zones = await tx<{ id: string; open: boolean; mine: boolean }[]>`
        SELECT pz.zone_id AS id, z.active AND l.active AS open, c.user_id IS NOT NULL AS mine
        FROM app.buying_plan_zone pz JOIN app.zone z ON z.id = pz.zone_id JOIN app.locality l ON l.id = pz.locality_id
        LEFT JOIN app.buying_plan_member_zone c
          ON c.buying_plan_id = pz.buying_plan_id AND c.zone_id = pz.zone_id AND c.user_id = ${userId}
        WHERE pz.buying_plan_id = ${id}`;
      const ids = (which: readonly { readonly id: string }[]) => which.map((zone) => zone.id);
      const asked = zones.filter((zone) => zoneIds.includes(zone.id));
      if (asked.length !== zoneIds.length) return invalid("zone_ids");
      const had = zones.filter((zone) => zone.mine);
      const older = expected !== (at.version ?? 1);
      // Sent with the version they have, the open ones alone are a choice: the one that closed doesn't come back (T18).
      const same = [had, ...(older ? [had.filter((zone) => zone.open)] : [])];
      if (at.joined && same.some((some) => sameZones(zoneIds, ids(some))))
        return answered(deps, tx, id, userId, who.now, 200);
      if (older) return stale(at);
      if (!at.joined) {
        const [plan] = await planRows(tx, tx`b.id = ${id}`, who.now);
        if (plan?.takes_members !== true) return CONFLICT;
      }
      if (asked.some((zone) => !zone.open)) return ZONE_CLOSED;
      if (!(await writeMember(tx, id, userId, at, who.now))) continue;
      await tx`DELETE FROM app.buying_plan_member_zone WHERE buying_plan_id = ${id} AND user_id = ${userId}`;
      await collectIn(tx, id, userId, zoneIds);
      return answered(deps, tx, id, userId, who.now, 200);
    }
    throw new Error("buying-plans: a member's row was there, then gone");
  });
}

/** The caller in the plan from `now`, one version up; false when their row appeared since it was read. */
async function writeMember(tx: Tx, id: string, userId: string, at: Standing, now: ServerNow): Promise<boolean> {
  const time = pgInstant(now.epochMicroseconds);
  const rows =
    at.version === null
      ? await tx`
          INSERT INTO app.buying_plan_member (buying_plan_id, user_id, joined_at, version, changed_at)
          VALUES (${id}, ${userId}, ${time}, 2, ${time}) ON CONFLICT DO NOTHING RETURNING 1`
      : await tx`
          UPDATE app.buying_plan_member
          SET joined_at = ${at.joined ? tx`joined_at` : time}, left_at = NULL, version = version + 1, changed_at = ${time}
          WHERE buying_plan_id = ${id} AND user_id = ${userId} RETURNING 1`;
  return rows.length > 0;
}

/**
 * « Quitter le plan » (leaveBuyingPlan; B33; P04): one person less in every count, at any time, and their zones gone with
 * them. What they have with a shop isn't touched. Its creator closes it instead: STATE_CONFLICT. For someone who isn't in
 * it, nothing changes, whatever the version.
 */
export async function leaveBuyingPlan(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const expected = ifMatch(request.headers["if-match"]);
  const turn = await memberTurn(deps, request);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const refused = await deps.sql.begin(async (tx): Promise<Refusing> => {
    const userId = callerId(request);
    const at = await standing(tx, id, userId);
    const who = await signedIn(deps, tx, request);
    if ("refusal" in who) return who;
    if (at === undefined) return NOT_FOUND;
    if (expected === undefined) return invalid("If-Match");
    if (at.creator_id === userId) return CONFLICT;
    if (!at.joined) return undefined;
    if (expected !== at.version) return stale(at);
    const time = pgInstant(who.now.epochMicroseconds);
    await tx`DELETE FROM app.buying_plan_member_zone WHERE buying_plan_id = ${id} AND user_id = ${userId}`;
    await tx`
      UPDATE app.buying_plan_member SET left_at = ${time}, version = version + 1, changed_at = ${time}
      WHERE buying_plan_id = ${id} AND user_id = ${userId}`;
    return undefined;
  });
  if (refused) return problem(reply, refused.refusal, refused.facts);
  return reply.code(204).send();
}

/**
 * « Fermer mon plan » (closeBuyingPlan; B33; P06): its creator ends it, for good. Nobody new joins or answers, whoever is
 * in it stays, and the offers made go on. For anyone else who reads it, FORBIDDEN, before the plan's row is taken, so that
 * somebody refused makes nobody wait; once it ended, STATE_CONFLICT.
 */
export async function closeBuyingPlan(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const closer = async (tx: Tx) => {
    const who = await signedIn(deps, tx, request);
    if ("refusal" in who) return who;
    const { userId } = who.person;
    const [plan] = await tx<{ creator_id: string; state: string }[]>`
      SELECT b.creator_id, app.buying_plan_state(b.state, b.ends_at, ${pgInstant(who.now.epochMicroseconds)}) AS state
      FROM app.buying_plan b
      WHERE b.id = ${id} AND ${buyingPlanSeenBy(tx, { id: tx`b.id`, state: tx`b.state` }, userId)}`;
    if (plan === undefined) return NOT_FOUND;
    const own = await allowed(deps, tx, request, { action: "buying_plan.close", creatorId: plan.creator_id }, false);
    return "refusal" in own ? own : { userId, open: plan.state === "open", now: who.now };
  };
  return keyed(
    deps,
    request,
    reply,
    "closeBuyingPlan",
    async (tx) => {
      const who = await closer(tx);
      return "refusal" in who ? who : undefined;
    },
    async (tx) => {
      const may = await closer(tx);
      if ("refusal" in may) return may;
      await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR UPDATE`;
      const who = await closer(tx);
      if ("refusal" in who) return who;
      if (!who.open) return CONFLICT;
      await tx`
        UPDATE app.buying_plan SET state = 'closed', ended_at = ${pgInstant(who.now.epochMicroseconds)} WHERE id = ${id}`;
      await outbox(tx, {
        type: "buying_plan.closed",
        aggregateType: "buying_plan",
        aggregateId: id,
        aggregateVersion: 2,
        requestId: request.id,
        now: who.now,
        payload: { buying_plan_id: id },
      });
      return answered(deps, tx, id, who.userId, who.now, 201);
    },
  );
}
