// Espace Pro's merchants and branches (the contract's getMyPro, createMerchant, getMerchant,
// updateMerchant, createBranch, getBranch and updateBranch; spec §2, §18, §26,
// §32; M01 to M03, M20; T6, T7, T13, T17, T20, T54; docs/plans/stage-1-merchants.md); the storefront's
// preview is ./storefront.ts's. A branch's
// photos are ./photos.ts's: attached by `photo_upload_ids`, their read URLs signed after the commit
// (docs/plans/stage-1-verification.md).
//
// Every decision is the authorization module's (`decide`), from the caller's grants as the database
// holds them, read again in the handler's own transaction after its locks (../grants.ts), at the
// branch the database says the object belongs to, never one the request or the phone names (T20).
// A merchant or branch the caller holds no grant at answers like a missing one (T7).
//
// The commands follow ./command.ts: the receipt; the locks, in the order account, merchant, branch,
// geography; the clock; the policy; the version; the write; the answer. The text a shop writes to be
// published (the business name, a branch's name, address and landmark) refuses a phone number,
// naming the field, before anything is written (T13): it goes on the storefront, a share card and
// public pages. A field inside `first_branch` is named by its path ("first_branch.name"). Like a
// missing header, it's judged after the policy, so a caller who can't see the merchant or branch
// learns nothing from what it sent (T7).

import type { ErrorCodeName } from "@monbro/contracts";
import { givesPhoneNumber, holdsPhoneNumber } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem, type ErrorFacts } from "./answers.ts";
import { STAFF_ROLES, type Person, type StaffRole } from "./authz/actor.ts";
import { campaignEligibility } from "./authz/campaigns.ts";
import { capabilitiesOf } from "./authz/capabilities.ts";
import { decide, rolesAt, type BranchFacts, type Request } from "./authz/decide.ts";
import { addressMoved, lockCheck, ownChecks, type CheckState } from "./branch-check-facts.ts";
import {
  canonicalJson,
  idempotencyKey,
  ifMatch,
  lockGeography,
  requestHash,
  runCommand,
  type Outcome,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { grantsOf, holdGrants } from "./grants.ts";
import { newId } from "./ids.ts";
import {
  askedDetails,
  branchDetails,
  changeDetails,
  judgeDetails,
  ownDetails,
  type DetailsSave,
  type OwnDetails,
} from "./product-details.ts";
import { attachPhotos, finishBranch, photosOf, signPhotos, type PhotoFacts } from "./photos.ts";
import { send } from "./respond.ts";
import { invitationsFor } from "./staff.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";

export type Refused = { readonly refusal: ErrorCodeName; readonly facts?: ErrorFacts };

const MISSING: Refused = { refusal: "NOT_FOUND" };

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

interface Hours {
  readonly day: (typeof DAYS)[number];
  readonly opens: string;
  readonly closes: string;
}

/** A day's periods at most (the contract's OpeningHours: "a day can have two"). */
export const PERIODS_A_DAY = 2;

/**
 * The hours in week order, each day's periods by their opening, or null when they aren't hours a
 * branch can have: a period that doesn't close after it opens, more than two on a day, or two that
 * overlap. "HH:MM" compares as text in time order.
 */
export function checkedHours(hours: readonly Hours[]): Hours[] | null {
  const sorted = hours
    .map((period) => ({ day: period.day, opens: period.opens, closes: period.closes }))
    .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || (a.opens < b.opens ? -1 : a.opens > b.opens ? 1 : 0));
  for (const [index, period] of sorted.entries()) {
    if (period.closes <= period.opens) return null;
    const before = sorted[index - 1];
    if (before?.day !== period.day) continue;
    if (period.opens < before.closes) return null;
    if (sorted.filter((other) => other.day === period.day).length > PERIODS_A_DAY) return null;
  }
  return sorted;
}

/** The first of `fields` (by name, in order) whose text holds a phone number (T13). */
function phoneIn(fields: readonly (readonly [string, string | undefined])[]): string | undefined {
  return fields.find(([, text]) => text !== undefined && holdsPhoneNumber(text))?.[0];
}

interface BranchText {
  readonly name?: string;
  readonly address?: string;
  readonly landmark?: string;
  readonly hours?: readonly Hours[];
}

/** What's wrong with a branch's text and hours, named under `prefix`: judged once the policy has passed (T7). */
function branchFault(branch: BranchText, prefix: string): string | undefined {
  const phone = phoneIn([
    [`${prefix}name`, branch.name],
    [`${prefix}address`, branch.address],
    [`${prefix}landmark`, branch.landmark],
  ]);
  if (phone !== undefined) return phone;
  if (branch.hours !== undefined && checkedHours(branch.hours) === null) return `${prefix}hours`;
  return undefined;
}

/**
 * The caller as the authorization module judges them, with their grants read again in `tx`, at the
 * clock sampled now: after the command's locks, so a grant that ended meanwhile gives nothing (T1, T20).
 * The grants are held FOR SHARE first (./grants.ts `holdGrants`), and the clock sampled after the
 * hold, so a revocation this waited for is seen. With `hold` false, nothing is held: a check made
 * before a command's locks can't take the grants ahead of the merchant's row, against the lock order
 * (./staff.ts).
 */
async function caller(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  hold: boolean,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const actor = request.authenticated?.actor;
  if (actor?.kind === "person" && hold) await holdGrants(tx, actor.userId);
  const now = await deps.clock.sample(tx);
  if (actor?.kind !== "person") return { refusal: "UNAUTHENTICATED" };
  const grants = await grantsOf(tx, actor.userId, now);
  return { person: { kind: "person", userId: actor.userId, grants }, now };
}

/** `caller`, then the authorization module's decision on `asked`. */
export async function allowed(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  asked: Request,
  hold = true,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const who = await caller(deps, tx, request, hold);
  if ("refusal" in who) return who;
  const decision = decide(who.person, asked, who.now);
  return decision.allowed ? who : { refusal: decision.refusal };
}

/** A branch's facts as the database has them (its merchant), locked when `lock` says so. */
export async function branchFacts(
  tx: postgres.TransactionSql,
  branchId: string,
  lock = false,
): Promise<BranchFacts | null> {
  const rows = lock
    ? await tx<{ merchant_id: string }[]>`SELECT merchant_id FROM app.branch WHERE id = ${branchId} FOR UPDATE`
    : await tx<{ merchant_id: string }[]>`SELECT merchant_id FROM app.branch WHERE id = ${branchId}`;
  const row = rows[0];
  return row ? { id: branchId, merchantId: row.merchant_id } : null;
}

/** Whether every id among `ids` names a category offered now (listCategories; app.category_offered). */
async function offered(tx: postgres.TransactionSql, ids: readonly string[]): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    SELECT c.id FROM app.category c
    WHERE c.id = ANY(${ids as string[]}) AND app.category_offered(c.id)
  `;
  return rows.length === ids.length;
}

/** The zone's locality, if the zone is open: active, in an active locality (spec §2). */
export async function openZone(tx: postgres.TransactionSql, zoneId: string): Promise<string | null> {
  const [row] = await tx<{ locality_id: string }[]>`
    SELECT z.locality_id FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
    WHERE z.id = ${zoneId} AND z.active AND l.active
  `;
  return row?.locality_id ?? null;
}

/**
 * Whether the address may still move to another zone: nobody is judging it, nor has (its shop's file, or its own check,
 * is a draft or needs information), and it has offered, answered, reserved and planned nothing. What it told a buyer
 * names its zone, which a move never changes (T59, T18), and a published plan is collected where it was published.
 */
async function mayMove(tx: postgres.TransactionSql, branchId: string): Promise<boolean> {
  const [row] = await tx<{ state: string; told: boolean }[]>`
    SELECT COALESCE(app.branch_check_state(b.id), v.status) AS state,
           EXISTS (SELECT 1 FROM app.offer WHERE branch_id = b.id)
             OR EXISTS (SELECT 1 FROM app.price_answer WHERE branch_id = b.id)
             OR EXISTS (SELECT 1 FROM app.reservation WHERE branch_id = b.id)
             OR EXISTS (SELECT 1 FROM app.campaign WHERE branch_id = b.id) AS told
    FROM app.branch b JOIN app.verification v ON v.merchant_id = b.merchant_id WHERE b.id = ${branchId}
  `;
  return row !== undefined && !row.told && ["draft", "to_send", "needs_information"].includes(row.state);
}

/** The contract's CategoryRef. */
export interface CategoryRef {
  readonly id: string;
  readonly name: string;
}

/** The categories each of these merchants sells that are offered now, by name in French order, as a storefront names them. */
export async function categoriesSold(
  tx: postgres.TransactionSql,
  merchantIds: readonly string[],
): Promise<Map<string, CategoryRef[]>> {
  const rows = await tx<(CategoryRef & { merchant_id: string })[]>`
    SELECT mc.merchant_id, c.id, c.name FROM app.merchant_category mc
    JOIN app.category c ON c.id = mc.category_id
    WHERE mc.merchant_id = ANY(${merchantIds as string[]}) AND app.category_offered(c.id)
    ORDER BY c.name COLLATE app.fr, c.id
  `;
  const sold = new Map<string, CategoryRef[]>(merchantIds.map((merchantId) => [merchantId, []]));
  for (const { merchant_id: merchantId, id, name } of rows) sold.get(merchantId)?.push({ id, name });
  return sold;
}

/** One merchant's, by their ids. */
export const categoriesOf = async (tx: postgres.TransactionSql, merchantId: string): Promise<string[]> =>
  ((await categoriesSold(tx, [merchantId])).get(merchantId) ?? []).map(({ id }) => id);

/** The merchant as its owner sees it (the contract's Merchant), or null when there's none. */
async function readMerchant(
  deps: Pick<Deps, "partner">,
  tx: postgres.TransactionSql,
  merchantId: string,
): Promise<Record<string, unknown> | null> {
  const [merchant] = await tx<{ business_name: string; suffix: string; version: number; created_us: string }[]>`
    SELECT business_name, pg_catalog.right(business_phone_e164, 2) AS suffix, version,
           (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
    FROM app.merchant WHERE id = ${merchantId}
  `;
  if (!merchant) return null;
  const branches = await tx<{ id: string; name: string; zone_id: string; zone_name: string }[]>`
    SELECT b.id, b.name, z.id AS zone_id, z.name AS zone_name
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
    WHERE b.merchant_id = ${merchantId} ORDER BY b.name COLLATE app.fr, b.id
  `;
  const [verification] = await tx<
    {
      id: string;
      status: string;
      permitted_activities: string[];
      requested_items: string[];
      reason: string | null;
      submitted_us: string | null;
      decided_us: string | null;
      version: number;
    }[]
  >`
    SELECT id, status, permitted_activities, requested_items, reason, version,
           (EXTRACT(EPOCH FROM submitted_at) * 1000000)::int8::text AS submitted_us,
           (EXTRACT(EPOCH FROM decided_at) * 1000000)::int8::text AS decided_us
    FROM app.verification WHERE merchant_id = ${merchantId}
  `;
  if (!verification) throw new Error("pro: a merchant without its verification");
  const submitted = fromMicros(verification.submitted_us);
  const decided = fromMicros(verification.decided_us);
  return {
    id: merchantId,
    business_name: merchant.business_name,
    business_phone_suffix: merchant.suffix,
    category_ids: await categoriesOf(tx, merchantId),
    branches: branches.map((branch) => ({
      id: branch.id,
      merchant_id: merchantId,
      name: branch.name,
      zone: { id: branch.zone_id, name: branch.zone_name },
    })),
    branch_checks: await ownChecks(tx, merchantId),
    verification: {
      id: verification.id,
      status: verification.status,
      permitted_activities: verification.permitted_activities,
      requested_items: verification.requested_items,
      ...(verification.reason === null ? {} : { reason: verification.reason }),
      ...(submitted === null ? {} : { submitted_at: contractInstant(submitted) }),
      ...(decided === null ? {} : { decided_at: contractInstant(decided) }),
      version: verification.version,
    },
    campaign_eligibility: await campaignEligibility(tx, merchantId, deps.partner),
    version: merchant.version,
    created_at: contractInstant(fromMicros(merchant.created_us) ?? 0n),
  };
}

export interface BranchRow {
  merchant_id: string;
  public_id: string;
  name: string;
  locality_id: string;
  locality_name: string;
  locality_active: boolean;
  zone_id: string;
  zone_name: string;
  zone_active: boolean;
  address: string;
  landmark: string | null;
  hours: Hours[];
  /** Its own check's state, or null when its shop's file judges it (FQ146). */
  check_state: CheckState | null;
  version: number;
}

export async function branchRow(tx: postgres.TransactionSql, branchId: string): Promise<BranchRow | null> {
  const [row] = await tx<BranchRow[]>`
    SELECT b.merchant_id, b.public_id, b.name, l.id AS locality_id, l.name AS locality_name,
           l.active AS locality_active, z.id AS zone_id, z.name AS zone_name, z.active AS zone_active,
           b.address, b.landmark, b.hours, app.branch_check_state(b.id) AS check_state, b.version
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = b.locality_id
    WHERE b.id = ${branchId}
  `;
  return row ?? null;
}

/**
 * The branch as its staff see it (the contract's Branch), its photos without their URLs: those are
 * signed once the transaction is over (./photos.ts `signPhotos`). Studio's pages of a shop leave what it says of itself
 * out: it judges that from a report.
 */
export function branchOf(
  branchId: string,
  row: BranchRow,
  photos: readonly PhotoFacts[],
  presentation?: OwnDetails,
): Record<string, unknown> {
  return {
    id: branchId,
    merchant_id: row.merchant_id,
    name: row.name,
    locality: { id: row.locality_id, name: row.locality_name },
    zone: { id: row.zone_id, name: row.zone_name },
    address: row.address,
    ...(row.landmark === null ? {} : { landmark: row.landmark }),
    hours: row.hours,
    photos: photos.map((photo) => ({ ...photo })),
    ...(presentation === undefined ? {} : { presentation: branchDetails(presentation) }),
    ...(row.check_state === null ? {} : { check_state: row.check_state }),
    version: row.version,
  };
}

/** The branch as `branchOf` says it, read whole; or null when there's none. */
async function readBranch(tx: postgres.TransactionSql, branchId: string): Promise<Record<string, unknown> | null> {
  const row = await branchRow(tx, branchId);
  if (row === null) return null;
  const photos = (await photosOf(tx, [branchId])).get(branchId) ?? [];
  return branchOf(branchId, row, photos, (await ownDetails(tx, "branch_id", [branchId])).get(branchId));
}

async function answerBranch(
  tx: postgres.TransactionSql,
  branchId: string,
  status: 200 | 201,
  now: ServerNow,
): Promise<Outcome> {
  const branch = await readBranch(tx, branchId);
  if (branch === null) return { refusal: "NOT_FOUND" };
  return { ok: { status, audience: "branch", schema: "Branch", value: branch, now } };
}

async function answerMerchant(
  deps: Pick<Deps, "partner">,
  tx: postgres.TransactionSql,
  merchantId: string,
  status: 200 | 201,
  now: ServerNow,
): Promise<Outcome> {
  const merchant = await readMerchant(deps, tx, merchantId);
  if (merchant === null) return { refusal: "NOT_FOUND" };
  return { ok: { status, audience: "owner", schema: "Merchant", value: merchant, now } };
}

/** The stored answer's own id: a replay is judged on what the answer names. */
function answeredId(answer: string): string {
  const parsed = JSON.parse(answer) as { id?: unknown };
  return typeof parsed.id === "string" ? parsed.id : "";
}

/**
 * Espace Pro's context (getMyPro): each branch the caller works at, with the roles their active
 * grants give there and what those let them do (T20), where the address's own check stands if it has
 * one (FQ146), and the merchants of those branches. Every merchant has its first branch from
 * registration, so its owner always works at one. Then the invitations waiting for the caller's
 * number (./staff.ts `invitationsFor`).
 */
export async function getMyPro(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" });
    if ("refusal" in who) return who;
    const merchantIds = [...new Set(who.person.grants.map((grant) => grant.merchantId))];
    const rows = await tx<
      {
        id: string;
        merchant_id: string;
        business_name: string;
        name: string;
        zone_id: string;
        zone_name: string;
        check_state: CheckState | null;
      }[]
    >`
      SELECT b.id, b.merchant_id, m.business_name, b.name, z.id AS zone_id, z.name AS zone_name,
             app.branch_check_state(b.id) AS check_state
      FROM app.branch b JOIN app.merchant m ON m.id = b.merchant_id JOIN app.zone z ON z.id = b.zone_id
      WHERE b.merchant_id = ANY(${merchantIds})
      ORDER BY m.business_name COLLATE app.fr, m.id, b.name COLLATE app.fr, b.id
    `;
    const merchants = new Map<string, string>();
    const branches: Record<string, unknown>[] = [];
    for (const row of rows) {
      const branch = { id: row.id, merchantId: row.merchant_id };
      // Each branch listed is one the authorization module shows the caller (T6), then its roles.
      if (!decide(who.person, { action: "branch.read", branch }, who.now).allowed) continue;
      const roles = rolesAt(who.person.grants, branch, who.now);
      merchants.set(row.merchant_id, row.business_name);
      const held: StaffRole[] = STAFF_ROLES.filter((role) => roles.has(role));
      branches.push({
        branch: {
          id: row.id,
          merchant_id: row.merchant_id,
          name: row.name,
          zone: { id: row.zone_id, name: row.zone_name },
        },
        ...(row.check_state === null ? {} : { check_state: row.check_state }),
        roles: held,
        capabilities: capabilitiesOf(held),
      });
    }
    return {
      context: {
        merchants: [...merchants].map(([id, name]) => ({ id, business_name: name })),
        branches,
        invitations: await invitationsFor(tx, who.person, who.now),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "ProContext", answer.context);
}

interface FirstBranchBody extends BranchText {
  readonly name: string;
  readonly address: string;
  readonly hours: readonly Hours[];
  readonly zone_id: string;
}

/**
 * Registers a merchant and its first branch (createMerchant; M01; spec §18), with the caller as its
 * owner: the merchant, its categories, the branch, the owner's grant and a draft verification, in
 * one command. The geography's lock is shared, so the zone is open when it commits (spec §2); each
 * category is one offered now.
 */
export async function createMerchant(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as {
    business_name: string;
    business_phone: string;
    category_ids: string[];
    first_branch: FirstBranchBody;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  // Anyone signed in to the app may register (`app.call`, which the route's onRequest asked), so
  // the header comes first.
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "createMerchant",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql, answer: string) => {
      const who = await allowed(deps, tx, request, { action: "merchant.read", merchantId: answeredId(answer) });
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "shared");
    const who = await allowed(deps, tx, request, { action: "app.call" });
    if ("refusal" in who) return who;
    const fault = phoneIn([["business_name", body.business_name]]) ?? branchFault(body.first_branch, "first_branch.");
    if (fault !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: fault } };
    const branch = body.first_branch;
    const localityId = await openZone(tx, branch.zone_id);
    if (localityId === null) return { refusal: "ZONE_NOT_ACTIVE", facts: { param: "first_branch.zone_id" } };
    if (!(await offered(tx, body.category_ids))) return { refusal: "NOT_FOUND", facts: { param: "category_ids" } };
    const at = pgInstant(who.now.epochMicroseconds);
    const merchantId = newId("mer");
    const branchId = newId("brn");
    await tx`
      INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
      VALUES (${merchantId}, ${body.business_name}, ${body.business_phone}, 1, ${at}, ${at})
    `;
    const categories = body.category_ids.map((id) => ({ merchant_id: merchantId, category_id: id }));
    await tx`INSERT INTO app.merchant_category ${tx(categories, "merchant_id", "category_id")}`;
    await insertBranch(tx, { id: branchId, merchantId, localityId, branch, at });
    await tx`
      INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
      VALUES (${newId("grt")}, ${merchantId}, NULL, ${who.person.userId}, 'owner', ${at}, ${at}, ${at})
    `;
    await tx`
      INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, version,
                                    created_at, updated_at)
      VALUES (${newId("ver")}, ${merchantId}, 'draft', '{}', '[]'::jsonb, 1, ${at}, ${at})
    `;
    return answerMerchant(deps, tx, merchantId, 201, who.now);
  });
}

async function insertBranch(
  tx: postgres.TransactionSql,
  row: { id: string; merchantId: string; localityId: string; branch: FirstBranchBody; at: string },
): Promise<void> {
  // The command judged the hours before it came here (`branchFault`): a refusal now is a bug, not input.
  const hours = checkedHours(row.branch.hours);
  if (hours === null) throw new Error("insertBranch: hours reached the write unchecked");
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours,
                            version, created_at, updated_at)
    VALUES (${row.id}, ${row.merchantId}, ${newId("bq")}, ${row.branch.name}, ${row.branch.zone_id},
            ${row.localityId}, ${row.branch.address}, ${row.branch.landmark ?? null},
            ${tx.json(hours)}, 1, ${row.at}, ${row.at})
  `;
}

export async function getMerchant(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "merchant.read", merchantId });
    if ("refusal" in who) return who;
    const merchant = await readMerchant(deps, tx, merchantId);
    return merchant === null ? MISSING : { merchant };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "owner", "Merchant", answer.merchant);
}

/**
 * Changes the merchant's details (updateMerchant; M20), under `If-Match`: the policy, so that nobody waits
 * behind what they can't see (T7); its row locked, then the clock and the owner's grant again, then the header
 * and the version. A list of categories replaces them.
 */
export async function updateMerchant(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const body = request.body as { business_name?: string; business_phone?: string; category_ids?: string[] };
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const first = await allowed(deps, tx, request, { action: "merchant.manage", merchantId }, false);
    if ("refusal" in first) return first;
    const [locked] = await tx<{ version: number; business_name: string }[]>`
      SELECT version, business_name FROM app.merchant WHERE id = ${merchantId} FOR UPDATE
    `;
    const who = await allowed(deps, tx, request, { action: "merchant.manage", merchantId });
    if ("refusal" in who) return who;
    const fault = phoneIn([["business_name", body.business_name]]);
    if (fault !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: fault } };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (!locked) return { refusal: "NOT_FOUND" };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (body.category_ids !== undefined && !(await offered(tx, body.category_ids))) {
      return { refusal: "NOT_FOUND", facts: { param: "category_ids" } };
    }
    const at = pgInstant(who.now.epochMicroseconds);
    await tx`
      UPDATE app.merchant
      SET business_name = COALESCE(${body.business_name ?? null}, business_name),
          business_phone_e164 = COALESCE(${body.business_phone ?? null}, business_phone_e164),
          version = version + 1, updated_at = ${at}
      WHERE id = ${merchantId}
    `;
    // Studio verifies the name it reads (FQ129): another one while it's deciding makes its page out of date.
    if (body.business_name !== undefined && body.business_name !== locked.business_name)
      await tx`
        UPDATE app.verification SET version = version + 1, updated_at = ${at}
        WHERE merchant_id = ${merchantId} AND status = 'submitted'
      `;
    if (body.category_ids !== undefined) {
      await tx`DELETE FROM app.merchant_category WHERE merchant_id = ${merchantId}`;
      const categories = body.category_ids.map((id) => ({ merchant_id: merchantId, category_id: id }));
      await tx`INSERT INTO app.merchant_category ${tx(categories, "merchant_id", "category_id")}`;
    }
    return answerMerchant(deps, tx, merchantId, 200, who.now);
  });
}

/**
 * Adds a branch (createBranch; M20), for the merchant's owner, in an open zone: the policy, holding nothing
 * (T7), and again under the locks; the geography's lock shared, so the zone stays open until it commits
 * (spec §2; T17), then the merchant's row shared, so a verification being submitted judges every branch
 * (./verification.ts). Its photos are attached as `updateBranch` attaches them.
 */
export async function createBranch(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const body = request.body as FirstBranchBody & { photo_upload_ids?: string[] };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the merchant learns nothing from the header (T7).
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "merchant.manage", merchantId }));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "createBranch",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const who = await allowed(deps, tx, request, { action: "merchant.manage", merchantId });
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = await allowed(deps, tx, request, { action: "merchant.manage", merchantId }, false);
      if ("refusal" in first) return first;
      await lockGeography(tx, "shared");
      await tx`SELECT 1 FROM app.merchant WHERE id = ${merchantId} FOR SHARE`;
      await lockUploads(tx, merchantId, body.photo_upload_ids);
      const who = await allowed(deps, tx, request, { action: "merchant.manage", merchantId });
      if ("refusal" in who) return who;
      const fault = branchFault(body, "");
      if (fault !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: fault } };
      const localityId = await openZone(tx, body.zone_id);
      if (localityId === null) return { refusal: "ZONE_NOT_ACTIVE", facts: { param: "zone_id" } };
      const branchId = newId("brn");
      await insertBranch(tx, {
        id: branchId,
        merchantId,
        localityId,
        branch: body,
        at: pgInstant(who.now.epochMicroseconds),
      });
      if (body.photo_upload_ids !== undefined && body.photo_upload_ids.length > 0) {
        const attached = await attachPhotos(tx, {
          branchId,
          merchantId,
          ids: body.photo_upload_ids,
          person: who.person,
          now: who.now,
        });
        if (typeof attached !== "string") return attached;
      }
      return answerBranch(tx, branchId, 201, who.now);
    },
    finishBranch(deps),
  );
}

export async function getBranch(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const facts = await branchFacts(tx, branchId);
    if (facts === null) return MISSING;
    const who = await allowed(deps, tx, request, { action: "branch.read", branch: facts });
    if ("refusal" in who) return who;
    const branch = await readBranch(tx, branchId);
    return branch === null ? MISSING : { branch };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  // After the transaction (T24).
  await signPhotos(deps, answer.branch["photos"] as Record<string, unknown>[]);
  return send(reply, 200, "branch", "Branch", answer.branch);
}

/**
 * Changes a branch's details (updateBranch; M20), for the owner or a manager there, under
 * `If-Match`: the policy, holding nothing (T7); its row and its own check locked, then the clock and the grants
 * again, then the header and the version. `photo_upload_ids` replaces its photos (./photos.ts), and `presentation` what
 * it says of itself, whole (./product-details.ts), in which no phone number may appear either (T13). It moves to another
 * open zone only while it's still to be judged and has told no buyer anything (`mayMove`): the geography, the shop
 * and its file are locked first, shared, so none moves under it. A change while Studio is looking at the address
 * makes Studio's page out of date (`addressMoved`). A change that changes nothing (the app's retry once its first
 * try went through) writes nothing and answers the branch as it is, its version unchanged.
 */
export async function updateBranch(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as BranchText & {
    zone_id?: string;
    photo_upload_ids?: string[];
    presentation?: DetailsSave;
  };
  const expected = ifMatch(request.headers["if-match"]);
  const said = body.presentation === undefined ? undefined : askedDetails(body.presentation);
  return runCommand(
    deps,
    reply,
    undefined,
    async (tx): Promise<Outcome> => {
      const seen = await branchFacts(tx, branchId);
      if (seen === null) return { refusal: "NOT_FOUND" };
      const first = await allowed(deps, tx, request, { action: "branch.manage", branch: seen }, false);
      if ("refusal" in first) return first;
      if (body.zone_id !== undefined) {
        await lockGeography(tx, "shared");
        const shop = tx`(SELECT merchant_id FROM app.branch WHERE id = ${branchId})`;
        await tx`SELECT 1 FROM app.merchant WHERE id = ${shop} FOR SHARE`;
        await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${shop} FOR SHARE`;
      }
      const facts = await branchFacts(tx, branchId, true);
      if (facts === null) return { refusal: "NOT_FOUND" };
      await lockCheck(tx, branchId);
      const recording = body.presentation?.recording_id;
      await lockUploads(tx, facts.merchantId, [
        ...(body.photo_upload_ids ?? []),
        ...(recording === undefined ? [] : [recording]),
      ]);
      const who = await allowed(deps, tx, request, { action: "branch.manage", branch: facts });
      if ("refusal" in who) return who;
      const fault = branchFault(body, "");
      if (fault !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: fault } };
      if (said === null || (said?.note != null && givesPhoneNumber(said.note)))
        return { refusal: "INVALID_REQUEST", facts: { param: "presentation.note" } };
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      const [row] = await tx<
        {
          version: number;
          name: string;
          address: string;
          landmark: string | null;
          hours: Hours[];
          zone_id: string;
          locality_id: string;
        }[]
      >`SELECT version, name, address, landmark, hours, zone_id, locality_id FROM app.branch WHERE id = ${branchId}`;
      if (!row) return { refusal: "NOT_FOUND" };
      if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
      let localityId = row.locality_id;
      const moves = body.zone_id !== undefined && body.zone_id !== row.zone_id;
      if (moves) {
        const locality = await openZone(tx, body.zone_id ?? "");
        if (locality === null) return { refusal: "ZONE_NOT_ACTIVE", facts: { param: "zone_id" } };
        if (!(await mayMove(tx, branchId))) return { refusal: "STATE_CONFLICT", facts: { param: "zone_id" } };
        localityId = locality;
      }
      let saysAnew: Parameters<typeof changeDetails>[3] | undefined;
      if (said !== undefined) {
        const before = (await ownDetails(tx, "branch_id", [branchId])).get(branchId);
        const by = { personId: who.person.userId, branchId };
        const judged = await judgeDetails(tx, said, before, by, "presentation");
        if ("refusal" in judged) return judged;
        if (judged.change) saysAnew = judged.to;
      }
      let photosChanged = false;
      if (body.photo_upload_ids !== undefined) {
        const attached = await attachPhotos(tx, {
          branchId,
          merchantId: facts.merchantId,
          ids: body.photo_upload_ids,
          person: who.person,
          now: who.now,
        });
        if (typeof attached !== "string") return attached;
        photosChanged = attached === "changed";
      }
      const hours = body.hours === undefined ? null : checkedHours(body.hours);
      // A new address said alone leaves the landmark of the one before: it helps find nothing there.
      const landmark =
        body.landmark ?? (body.address !== undefined && body.address !== row.address ? null : row.landmark);
      const detailsChanged =
        (body.name !== undefined && body.name !== row.name) ||
        (body.address !== undefined && body.address !== row.address) ||
        landmark !== row.landmark ||
        (hours !== null && canonicalJson(hours) !== canonicalJson(row.hours));
      if (saysAnew !== undefined)
        await changeDetails(tx, "branch_id", branchId, saysAnew, { personId: who.person.userId, now: who.now });
      const shopChanged = moves || detailsChanged || photosChanged;
      if (shopChanged || saysAnew !== undefined) {
        await tx`
          UPDATE app.branch
          SET name = COALESCE(${body.name ?? null}, name),
              address = COALESCE(${body.address ?? null}, address),
              landmark = ${landmark},
              hours = COALESCE(${hours === null ? null : tx.json(hours)}, hours),
              zone_id = COALESCE(${body.zone_id ?? null}, zone_id), locality_id = ${localityId},
              version = version + 1, updated_at = ${pgInstant(who.now.epochMicroseconds)}
          WHERE id = ${branchId}
        `;
        // What Studio judges at an address is where and what it is, never what it says of itself.
        if (shopChanged) await addressMoved(tx, branchId, who.now);
      }
      return answerBranch(tx, branchId, 200, who.now);
    },
    finishBranch(deps),
  );
}
