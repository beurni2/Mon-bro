// The privacy matrix (docs/TECH-DESIGN.md section 9; T6, T7, T9; docs/plans/stage-0-schema.md):
// every route the API registers, as every role, in every state its object has, with the answer each
// cell expects. matrix.test.ts fails on a registered route with no row, on a row for a route that
// isn't registered, and on a row whose cells aren't exactly the roles the world can make now.
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { SIGNATURE_HEADER } from "@monbro/api/testing";
import type { ErrorCodeName } from "@monbro/contracts";
import type { LightMyRequestResponse } from "fastify";
import { letters } from "../random.ts";
import type { ScannerAudience } from "./scanner.ts";
import { askCode, hidden, planted, studioToken } from "./steps.ts";
import {
  ALERT_READS,
  amountSentinel,
  BRANCH_REF_READERS,
  CATALOG_SELLERS,
  DOSSIER_READERS,
  FIRST_BRANCH_STAFF,
  CATEGORY_READERS,
  LEAD_READERS,
  MERCHANT_STAFF,
  nameSentinel,
  OFFER_SELLERS,
  ONE_MONEY_CASE,
  CASE_CORRECTIONS,
  CORRECTIONS,
  ONE_DIFFERENCE,
  ONE_PAYOUT,
  ONE_PLAN_IN_S05,
  ONE_PLAN_IN_S06,
  ONE_REFUND,
  OPEN_FOR_LEADS,
  OWNER_CASES,
  PERSON_ROLES,
  phoneSentinel,
  priceSentinel,
  PROPOSAL_READERS,
  random,
  referenceSentinel,
  SECOND_BRANCH_STAFF,
  PAYOUT_CASES,
  SHOP_CASES,
  PRICE_CHECK,
  STUDIO_DETAILS,
  STUDIO_MODERATION,
  inS05,
  SUSPENDED_BRANCH_STAFF,
  type CaseOf,
  type CatalogSeller,
  type Credentials,
  type Guidance,
  type PriceGuidance,
  type PriceVoice,
  type MessageOf,
  type MoneyCaseOf,
  type OfferShop,
  type DetailsOf,
  type DetailsReportOf,
  type PersonRole,
  type PaymentOf,
  type CorrectionOf,
  type DifferenceOf,
  type PayoutOf,
  type RefundOf,
  type PlantedWorld,
  type Proposals,
  type Reading,
  type Requests,
  type OfferSessions,
  type PlanSessions,
  type PlantedBuyingPlan,
  type PlantedPlan,
  type ShopGuidance,
  type ShopVoice,
  type ReservationOf,
  type Sentinel,
  type Suggestions,
  type ThreadOf,
  type Voice,
  type World,
} from "./world.ts";

/** Section 9's roles, all of them. */
export const ROLES = [
  "guest",
  "buyer.owner",
  "buyer.other",
  "plan.creator",
  "plan.member",
  "plan.non_member",
  "seller.eligible_branch",
  "seller.competing_branch",
  "cashier.branch",
  "cashier.other_branch",
  "staff.manager",
  "staff.owner",
  "staff.finance",
  "staff.revoked",
  "staff.suspended_branch",
  "seller.category_only",
  "seller.registration_pending",
  "seller.registration_paused",
  "seller.unavailable",
  "seller.attribute_unknown",
  "seller.wrong_condition",
  "seller.wrong_zone",
  "seller.version_ineligible",
  "seller.merchant_unapproved",
  "seller.eligibility_lost",
  "seller.plan_participants_ineligible",
  "seller.stock_unknown",
  "seller.offer_holder_lost_eligibility",
  "studio.support",
  "studio.finance",
  "studio.admin",
] as const;
export type Role = (typeof ROLES)[number];

/**
 * The roles the schema can't make yet, with the slice that makes them. When one arrives, its slice
 * takes it off this list and gives it a cell in every row, or matrix.test.ts fails.
 */
export const PENDING = {
  "seller.plan_participants_ineligible": "Stage 7 (Plans d'achat)",
} as const satisfies Partial<Record<Role, string>>;

export type ActiveRole = Exclude<Role, keyof typeof PENDING>;
export const ACTIVE_ROLES = ROLES.filter((role): role is ActiveRole => !(role in PENDING));

/** What a cell expects: the status, the error's code if it's one, and who the answer is for (T9). */
export interface Cell {
  readonly status: number;
  readonly code?: ErrorCodeName;
  readonly audience: ScannerAudience;
  /**
   * On a FORBIDDEN or RATE_LIMITED cell: the answer comes before the path's object is looked up, so a guessed
   * id must answer exactly as the cell does (T7), where it must otherwise answer NOT_FOUND: a branch's staff
   * without the capability, the body naming the branch, whose policy is asked first (T20); an account past a
   * limit taken before anything is looked up (reportIntent's).
   * On an UNAUTHENTICATED cell, and on a FORBIDDEN one of Studio's, which are always before any lookup: false says it
   * isn't, so a guessed id must answer NOT_FOUND (receiveProviderEvent's, whose path names the partner that signs; and
   * decideStudioCorrection's, of its own author, who reads the correction). Nothing else honours it.
   */
  readonly beforeLookup?: boolean;
  /**
   * On a NOT_FOUND cell whose path's objects are there for the caller: the field of the body that names what isn't. The
   * answer names that field, and is exactly the one of the same request with an id that doesn't exist there (T7); and
   * another state lets the role in at that same path.
   */
  readonly hides?: string;
}

/**
 * A request a cell's step sends before the cell's own: always to a route of the contract's. Its
 * answer is scanned as the cell's caller's own, about themselves (`self`), unless the step names who
 * it's sent as and for which audience: a Studio change an admin makes before the cell's request.
 */
export interface StepRequest {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: `/v1/${string}`;
  readonly payload?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly as?: { readonly role: ActiveRole; readonly audience: ScannerAudience };
}

/** Sends a step through the cell's app; the harness scans its answer and keeps what it hands out from the logs. */
export type Inject = (request: StepRequest) => Promise<LightMyRequestResponse>;

/** What a cell's request is made from: the world, the role, its fresh session, and the steps before it. */
export interface CellContext {
  readonly world: World;
  readonly role: ActiveRole;
  readonly credentials: Credentials | undefined;
  readonly inject: Inject;
}

/** What a cell's request carries beside its path and credentials, made fresh for each cell. */
export interface Prepared {
  readonly body?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
  /** The query's parameters, before the probe's own; one said several times as the list of its values. */
  readonly query?: Readonly<Record<string, string | readonly string[]>>;
  /** Values the request plants, with the roles that may see them in an answer. */
  readonly sentinels?: readonly Sentinel[];
  /** Values an answer may carry but no log line: a code, a challenge, a token the cell sends. */
  readonly logOnly?: readonly Sentinel[];
}

export interface State {
  readonly name: string;
  /** Whether the API's database answers in this state. */
  readonly database: "answers" | "unreachable";
  /** The path's ids for this state's object, from the world. */
  readonly params?: (world: World) => Readonly<Record<string, string>>;
  /** The request's body and headers, and the steps before it (asking for a code, say). */
  readonly request?: (context: CellContext) => Promise<Prepared>;
  readonly cells: Readonly<Record<ActiveRole, Cell>>;
}

export interface Row {
  readonly operationId: string;
  readonly states: readonly State[];
}

/** The same cell for every role the world can make now. */
export function everyRole(cell: Cell): Record<ActiveRole, Cell> {
  return Object.fromEntries(ACTIVE_ROLES.map((role) => [role, cell])) as Record<ActiveRole, Cell>;
}

/**
 * The cells of an operation that needs a session: the guest, the app's sessions (the buyers and the
 * shops' staff, all people signed in to the app), and Studio's sessions.
 */
export function byKind(guest: Cell, people: Cell, studio: Cell): Record<ActiveRole, Cell> {
  return {
    guest,
    ...(Object.fromEntries(PERSON_ROLES.map((role) => [role, people])) as Record<PersonRole, Cell>),
    "studio.support": studio,
    "studio.finance": studio,
    "studio.admin": studio,
  };
}

/** A cell whose answer is for the caller about themselves (T9). */
function self(status: number, code?: ErrorCodeName): Cell {
  return code === undefined ? { status, audience: "self" } : { status, code, audience: "self" };
}

const UNAUTHENTICATED = self(401, "UNAUTHENTICATED");

/**
 * A code request for a fresh number from a fresh installation, after `before` (another request for
 * the same number, say). The number and the installation are planted: the answer carries the
 * number's last two digits only, and no log line carries either.
 */
function codeRequest(before?: (inject: Inject, phone: string, installation: string) => Promise<void>) {
  return async ({ world, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const phone = w.number();
    const installation = w.installation();
    if (before) await before(inject, phone.e164, installation.id);
    return { body: { phone: phone.e164, installation_id: installation.id }, sentinels: [phone, installation] };
  };
}

/** A verify for a code `asker` asked for, sent with `code(right)` from `from(installation)`. */
function verifyRequest(options: {
  readonly staff?: boolean;
  readonly client: "app" | "studio";
  readonly code?: (right: string) => string;
  readonly elsewhere?: boolean;
  readonly usedBefore?: boolean;
}) {
  return async ({ world, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const installation = w.installation();
    const phone = options.staff ? (await w.staff("enrolled")).phone : w.number().e164;
    const challenge = await askCode(inject, phone, installation.id);
    const right = w.code(phone);
    const sentFrom = options.elsewhere ? w.installation() : installation;
    const body = {
      challenge_id: challenge,
      code: options.code ? options.code(right) : right,
      installation_id: sentFrom.id,
      client: options.client,
    };
    if (options.usedBefore) await inject({ method: "POST", url: "/v1/auth/verify", payload: body });
    // The code itself is the world's sentinel, for no answer and no log line (world.ts).
    return {
      body,
      sentinels: [hidden("the cell's number", phone), installation, sentFrom],
      logOnly: [hidden("the cell's challenge", challenge)],
    };
  };
}

/** A wrong code: the world's codes start with 6 to 9 (world.ts, plantedCode). */
const wrongCode = (right: string): string => (right.startsWith("0") ? "100000" : "000000");

/** A second factor's call with a token from a fresh staff member in `state`, after `before`. */
function secondFactorRequest(options: {
  readonly url: "enrollment" | "verify";
  readonly staff: "enrolling" | "enrolled" | "locked";
  readonly code?: "right" | "wrong";
  readonly elsewhere?: boolean;
  readonly revoked?: boolean;
}) {
  return async ({ world, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const staff = await w.staff(options.staff);
    const installation = w.installation();
    const token = await studioToken(inject, w, staff.phone, installation.id);
    if (options.revoked) await w.revoke(staff.phone);
    const sentFrom = options.elsewhere ? w.installation() : installation;
    const right = staff.secret ? await w.totp(staff.secret) : "000000";
    const body =
      options.url === "enrollment"
        ? { second_factor_token: token, installation_id: sentFrom.id }
        : {
            second_factor_token: token,
            totp_code: options.code === "wrong" ? wrongCode(right) : right,
            installation_id: sentFrom.id,
          };
    return {
      body,
      sentinels: [
        hidden("the staff member's number", staff.phone),
        installation,
        sentFrom,
        hidden("the second factor's token", token),
      ],
    };
  };
}

/** A refresh with the role's own refresh token (a well-formed unknown one for the guest), after `before`. */
function refreshRequest(options: { readonly elsewhere?: boolean; readonly before?: "refresh" | "sign-out" }) {
  return async ({ world, inject, credentials }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const token = credentials?.refresh ?? `mbr_${randomBytes(32).toString("base64url")}`;
    const installation = options.elsewhere || !credentials ? w.installation().id : credentials.installation;
    const body = { refresh_token: token, installation_id: installation };
    if (options.before === "refresh") await inject({ method: "POST", url: "/v1/auth/refresh", payload: body });
    if (options.before === "sign-out" && credentials) {
      await inject({
        method: "POST",
        url: "/v1/auth/sign-out",
        headers: { authorization: `Bearer ${credentials.access}` },
      });
    }
    return {
      body,
      sentinels: [hidden("the refresh token sent", token), hidden("the installation sent", installation)],
    };
  };
}

const isPerson = (role: ActiveRole): role is PersonRole => (PERSON_ROLES as readonly string[]).includes(role);

/** A change to the role's own profile, with `If-Match` from `version` (the current one, for a person). */
function profileChange(
  body: (role: ActiveRole) => { body: Record<string, unknown>; sentinels: Sentinel[] },
  version: (current: number) => string | undefined,
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const current = isPerson(role) ? await w.version(role) : 1;
    const ifMatch = version(current);
    const made = body(role);
    return {
      body: made.body,
      ...(ifMatch === undefined ? {} : { headers: { "if-match": ifMatch } }),
      sentinels: made.sentinels,
    };
  };
}

function newName(role: ActiveRole): { body: Record<string, unknown>; sentinels: Sentinel[] } {
  // The world's merchant's owner reads its current staff's names in its list of staff
  // (listStaffGrants; StaffGrant.member.display_name, while the grant is active).
  const readers: Role[] = role !== "staff.owner" && MERCHANT_STAFF.includes(role) ? [role, "staff.owner"] : [role];
  const name = nameSentinel(`the name ${role} sets`, readers);
  return { body: { display_name: name.name }, sentinels: [name] };
}

/**
 * Mes zones, from the role's own choices (the shared zone and a buyer's own open one), with
 * `If-Match` from `version`; with `archived`, a zone Studio archived (a buyer's own, or the world's).
 */
function zonesRequest(version: (current: number) => string | undefined, archived = false) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const buyer = role === "buyer.owner" || role === "buyer.other" ? role : undefined;
    const current = isPerson(role) ? await w.version(role) : 1;
    const own = buyer ? world.ids.own[buyer] : undefined;
    const zones = own
      ? [world.ids.zone, archived ? own.archived : own.open]
      : archived
        ? [world.ids.zone, w.shops.archived]
        : [world.ids.zone];
    const ifMatch = version(current);
    return {
      body: { locality_id: world.ids.locality, zone_ids: zones },
      ...(ifMatch === undefined ? {} : { headers: { "if-match": ifMatch } }),
    };
  };
}

function everyone(status: number, code?: ErrorCodeName): Cell {
  return code === undefined ? { status, audience: "everyone" } : { status, code, audience: "everyone" };
}

function studio(status: number, code?: ErrorCodeName): Cell {
  return code === undefined ? { status, audience: "studio" } : { status, code, audience: "studio" };
}

const FORBIDDEN_STUDIO = studio(403, "FORBIDDEN");

/**
 * The cells of a Studio operation: the guest UNAUTHENTICATED; the app's sessions FORBIDDEN before
 * anything is looked up (T7); each Studio role its own.
 */
function studioCells(cells: { admin: Cell; support: Cell; finance: Cell }): Record<ActiveRole, Cell> {
  return {
    ...byKind(UNAUTHENTICATED, FORBIDDEN_STUDIO, FORBIDDEN_STUDIO),
    "studio.support": cells.support,
    "studio.finance": cells.finance,
    "studio.admin": cells.admin,
  };
}

/** A cell whose answer is for the merchant's owner about their merchant: its record (T9). */
function ofOwner(status: number, code?: ErrorCodeName): Cell {
  return code === undefined ? { status, audience: "owner" } : { status, code, audience: "owner" };
}

/** A cell whose answer is for a branch's staff about that branch (T9, T20). */
function ofBranch(status: number, code?: ErrorCodeName): Cell {
  return code === undefined ? { status, audience: "branch" } : { status, code, audience: "branch" };
}

/** A cell whose answer is the public storefront as a guest will see it, previewed (T9, T16). */
function ofStorefront(status: number): Cell {
  return { status, audience: "storefront" };
}

// An error's body is the same for every audience (scanner.ts ERROR_FIELDS), so Espace Pro's
// refusals share these cells, whichever audience the route's answer has.
const NOT_FOUND_PRO = ofBranch(404, "NOT_FOUND");
const FORBIDDEN_PRO = ofBranch(403, "FORBIDDEN");
/** FORBIDDEN by the policy on the branch the body names, before the path's object is looked up (T7, T20). */
const FORBIDDEN_FIRST: Cell = { ...FORBIDDEN_PRO, beforeLookup: true };

/**
 * The cells of an Espace Pro operation on the world's merchant or one of its branches: the guest
 * and Studio's sessions UNAUTHENTICATED (it's the app's); each person the cell `people` names, and
 * anyone else NOT_FOUND, as for a missing object (T7).
 */
function shopCells(people: Partial<Record<PersonRole, Cell>>, rest: Cell = NOT_FOUND_PRO): Record<ActiveRole, Cell> {
  const cells = byKind(UNAUTHENTICATED, rest, UNAUTHENTICATED);
  return { ...cells, ...people };
}

/** For the owner alone; the merchant's other staff FORBIDDEN (they see it in Espace Pro); anyone else NOT_FOUND. */
function ownerCells(owner: Cell): Record<ActiveRole, Cell> {
  return shopCells({
    "staff.owner": owner,
    "staff.manager": FORBIDDEN_PRO,
    "staff.finance": FORBIDDEN_PRO,
    "seller.eligible_branch": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
    "cashier.other_branch": FORBIDDEN_PRO,
    "staff.suspended_branch": FORBIDDEN_PRO,
  });
}

/** For the owner or a manager at the first branch; its other staff FORBIDDEN; anyone else NOT_FOUND. */
function managerCells(allowed: Cell): Record<ActiveRole, Cell> {
  return shopCells({
    "staff.owner": allowed,
    "staff.manager": allowed,
    "staff.finance": FORBIDDEN_PRO,
    "seller.eligible_branch": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
}

/** A shop's plans, followed (M14, M18; T20): its owner's, its managers' and its finance's; its other staff FORBIDDEN. */
const followerCells = (allowed: Cell): Record<ActiveRole, Cell> =>
  shopCells({
    "staff.owner": allowed,
    "staff.manager": allowed,
    "staff.finance": allowed,
    "seller.eligible_branch": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
/** One of the world's plans, asked for at a branch. */
const planAt = (at: BranchAt, which: PlantedPlan | "unknown") => (world: World) => ({
  ...branchCasesAt(at)(world),
  campaign_id: which === "unknown" ? unknownId("pl") : planted(world).campaigns[which],
});

/** « Annuler le plan » (cancelBranchCampaign): under a fresh key; the key its caller has just used; or none. */
const planCancelled =
  (kind: "fresh" | "replay" | "keyless") =>
  async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "staff.owner") {
      const { open, again } = planted(world).campaigns;
      const first = await inject({
        ...{ method: "POST", url: `/v1/branches/${open.branch}/campaigns/${again}/cancellation` },
        ...{ headers: { ...headers, authorization: `Bearer ${credentials?.access ?? ""}` } },
        as: { role, audience: "branch" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: ${role}'s first cancellation answered ${first.body}`);
    }
    return { headers };
  };

/**
 * « Confirmer cette adresse » (confirmCampaignAddress; FQ176): the address the branches of the world have, or one they
 * don't, under a fresh key; the key its caller has just used; or none.
 */
const planMoved =
  (kind: "fresh" | "replay" | "unread" | "keyless") =>
  async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { headers } = keyed(kind === "keyless");
    const body = { address: kind === "unread" ? "Rue 14" : "Rue 12" };
    if (kind === "replay" && role === "staff.owner") {
      const { open, movedTwice } = planted(world).campaigns;
      const first = await inject({
        ...{ method: "POST", url: `/v1/branches/${open.branch}/campaigns/${movedTwice}/address`, payload: body },
        ...{ headers: { ...headers, authorization: `Bearer ${credentials?.access ?? ""}` } },
        as: { role, audience: "branch" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: ${role}'s first confirmation answered ${first.body}`);
    }
    return { headers, body };
  };

/**
 * A plan's draft for the shop that's paid, with nothing wrong: ten pieces, open five days, collected from the first
 * Monday after it closes, the one day that shop opens, to the next.
 */
function rightDraft(registration: string) {
  const closes = new Date(Date.now() + 5 * 86_400_000);
  const until = (8 - closes.getUTCDay()) % 7 || 7;
  const day = (ahead: number) => new Date(closes.getTime() + ahead * 86_400_000).toISOString().slice(0, 10);
  const tiers = [
    { from: 1, unit_xof: 90_000 },
    { from: 5, unit_xof: 80_000 },
  ];
  return {
    registration_id: registration,
    terms: {
      ...{ places: 10, minimum: 2, warranty_months: 6, tiers, upfront: "deposit", deposit_xof: 20_000 },
      starting_xof: 120_000,
      ...{ closes_at: closes.toISOString(), pickup_from: day(until), pickup_until: day(until + 7) },
    },
  };
}

/**
 * The publication of that draft (publishBranchCampaign), as the cell's caller read it, whatever branch the path names:
 * fresh; the same key and body sent just before; the same key with another hash; terms they haven't read; or no key. It
 * answers the Plan d'achat `answers`, if given.
 */
function campaignPublication(
  kind: "fresh" | "replay" | "mismatch" | "unread" | "keyless",
  sells?: (w: ReturnType<typeof planted>) => string,
  answers?: PlantedBuyingPlan | "unknown",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const registration = sells === undefined ? await planted(world).unplanned() : sells(planted(world));
    const draft = rightDraft(registration);
    const { branch } = planted(world).campaigns.open;
    const { headers } = keyed(kind === "keyless");
    const authorization = { authorization: `Bearer ${credentials?.access ?? ""}` };
    let hash = "0".repeat(64);
    if (role === "staff.owner" && kind !== "unread" && sells === undefined) {
      const answer = await inject({
        ...{ method: "POST", url: `/v1/branches/${branch}/campaign-previews`, headers: authorization },
        ...{ payload: draft, as: { role, audience: "branch" } },
      });
      hash = answer.json<{ terms_hash?: string }>().terms_hash ?? hash;
      if (kind === "replay" || kind === "mismatch") {
        const first = await inject({
          ...{ method: "POST", url: `/v1/branches/${branch}/campaigns`, headers: { ...authorization, ...headers } },
          ...{ payload: { ...draft, terms_hash: hash }, as: { role, audience: "branch" } },
        });
        if (first.statusCode !== 201) throw new Error(`privacy: ${role}'s first publication answered ${first.body}`);
      }
      if (kind === "mismatch") hash = "f".repeat(64);
    }
    const to = answers === undefined ? {} : buyingPlan(answers)(world);
    return { body: { ...draft, terms_hash: hash, ...to }, headers };
  };
}

/** What « Payer » sends of a quote a phone no longer has: whoever has their place gets it, whatever this says (F01). */
const lostQuote = (quoteId: string) => ({
  ...{ quote_id: quoteId, terms_hash: "0".repeat(64), network_id: "reseau_a", accepts_maximum_xof: 1 },
  accepts_terms: true,
});
/** What a quote is asked for: that many pieces (ADR-095). */
const quoting = (pieces: number) => () =>
  Promise.resolve({ body: { quantity: pieces }, headers: keyed(false).headers });
/** One, by whoever says they come from the Plan d'achat `which` (B34). */
const quotingFrom = (which: PlantedBuyingPlan | "unknown") => (context: CellContext) =>
  Promise.resolve({ body: buyingPlan(which)(context.world), headers: keyed(false).headers });
/**
 * « Payer » in the plan `which` (joinCampaign; B17), as each who signed in to the app sends what they were just quoted
 * there, for one piece or `pieces`: `fresh`; that key and body sent just before; that key sent before with another body; without a key; or a price
 * they weren't told. Whoever has a place there already isn't quoted, and sends an old quote; so does who works there.
 */
function joining(which: PlantedPlan, kind: "fresh" | "replay" | "mismatch" | "keyless" | "untold", pieces?: number) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { headers } = keyed(kind === "keyless");
    let body: Readonly<Record<string, unknown>> = lostQuote(unknownId("cqt"));
    if (!credentials || !isPerson(role)) return { body, headers };
    const url = `/v1/campaigns/${planted(world).campaigns[which]}` as const;
    const authorization = { authorization: `Bearer ${credentials.access}` };
    const asked = await inject({
      ...{ method: "POST", url: `${url}/quotes`, headers: { ...authorization, "idempotency-key": randomUUID() } },
      ...(pieces === undefined ? {} : { payload: { quantity: pieces } }),
      as: { role, audience: "self" },
    });
    if (asked.statusCode === 201) {
      const quote = asked.json<{
        id: string;
        terms_hash: string;
        maximum_xof: number;
        outside_my_zones: boolean;
        networks: { id: string }[];
      }>();
      body = {
        ...{ quote_id: quote.id, terms_hash: quote.terms_hash, network_id: quote.networks[0]?.id },
        ...{ accepts_maximum_xof: quote.maximum_xof + (kind === "untold" ? 1 : 0), accepts_terms: true },
        ...(quote.outside_my_zones ? { accepts_pickup_outside_my_zones: true } : {}),
      };
    }
    if (kind === "replay" || kind === "mismatch") {
      const first = await inject({
        ...{ method: "POST", url: `${url}/participations`, headers: { ...authorization, ...headers }, payload: body },
        as: { role, audience: "self" },
      });
      if (first.statusCode !== (PLANS_SHOP.includes(role) ? 403 : 202))
        throw new Error(`privacy: ${role}'s first « Payer » answered ${first.body}`);
      if (kind === "mismatch") body = { ...body, accepts_maximum_xof: 2 };
    }
    return { body, headers };
  };
}
/** The buyers' plans (B16, B17): `people` for whoever signed in to the app, but the two buyers who have a place. */
const joinerCells = (people: Cell, placed: Cell = people): Record<ActiveRole, Cell> => ({
  ...byKind(UNAUTHENTICATED, people, UNAUTHENTICATED),
  ...{ "buyer.owner": placed, "buyer.other": placed },
});
/**
 * The plan `which`, where the owning buyer's place must still read `state`: it's there to scan, with the purchase of one
 * that counts, which no other row reads, so no row before this one may end it.
 */
function placeStill(which: PlantedPlan, state: "confirmed" | "counted") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    if (role !== "buyer.owner" || !credentials) return {};
    const answer = await inject({
      ...{ method: "GET", url: `/v1/me/campaigns/${planted(world).campaigns[which]}` },
      ...{ headers: { authorization: `Bearer ${credentials.access}` }, as: { role, audience: "self" } },
    });
    const { participation: its } = answer.json<{ participation?: { state: string; purchase_id?: string } }>();
    if (its?.state !== state || (its.purchase_id !== undefined) !== (state === "counted"))
      throw new Error(`privacy: the owning buyer's place in ${which} isn't ${state} any more: a row before ended it`);
    return {};
  };
}
/**
 * `next`, while the other buyer's place in `joined` still waits for its money: what it answers counts that piece as taken and
 * that payment as one of two. The place lasts five minutes of the real clock (T35), so a part that gets here later says so.
 */
const whilePaying =
  (next: (context: CellContext) => Promise<Prepared>) =>
  async (context: CellContext): Promise<Prepared> => {
    const { world, role, credentials, inject } = context;
    if (role === "buyer.other" && credentials) {
      const answer = await inject({
        ...{ method: "GET", url: `/v1/me/campaigns/${planted(world).campaigns.joined}` },
        ...{ headers: { authorization: `Bearer ${credentials.access}` }, as: { role, audience: "self" } },
      });
      const state = answer.json<{ participation?: { state: string } }>().participation?.state;
      if (state !== "paying")
        throw new Error(
          `privacy: the other buyer doesn't pay in joined any more (${String(answer.statusCode)} ${state ?? "no place"}): its five minutes are over, or a row before ended it`,
        );
    }
    return next(context);
  };
/** Who works at the shop those plans are of: nobody joins their own shop's (FQ174). */
const PLANS_SHOP: readonly Role[] = ["staff.owner", "staff.finance"];
const ownShopCells = (people: Cell, placed: Cell = people): Record<ActiveRole, Cell> => ({
  ...joinerCells(people, placed),
  ...Object.fromEntries(PLANS_SHOP.map((role) => [role, self(403, "FORBIDDEN")])),
});
/** A place in a plan (B20), and the cells of `whose` it is: to anyone else signed in to the app it isn't there (T7). */
const placeAt = (which: keyof PlantedWorld["campaigns"]["places"]) => (world: World) => ({
  participation_id: planted(world).campaigns.places[which].id,
});
const placeCells = (whose: "buyer.owner" | "buyer.other", its: Cell): Record<ActiveRole, Cell> => ({
  ...byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
  [whose]: its,
});
const buyersPlan = (which: PlantedPlan | "unknown") => (world: World) => ({
  campaign_id: which === "unknown" ? unknownId("pl") : planted(world).campaigns[which],
});

/** A planted Plan d'achat (B33), and its cells: its creator's, its member's, and `people`'s, who signed in to the app. */
const buyingPlan = (which: PlantedBuyingPlan | "unknown") => (world: World) => ({
  buying_plan_id: which === "unknown" ? unknownId("pa") : planted(world).buyingPlans[which],
});
const buyingCells = (people: Cell, creator: Cell = people, member: Cell = people): Record<ActiveRole, Cell> => ({
  ...byKind(UNAUTHENTICATED, people, UNAUTHENTICATED),
  ...{ "plan.creator": creator, "plan.member": member },
});
/** The ones everyone reads. */
const BUYING_READ = {
  open: "one that's open",
  closed: "one its creator closed",
  forgotten: "one ended ten days ago",
  quiet: "one where they're switched off",
} as const;
/** One of them asked for at a shop's branch (M23): the world's, the requests place's, or another by its id. */
const wantedAt = (at: (w: PlantedWorld) => string, which: PlantedBuyingPlan | "unknown") => (world: World) => ({
  branch_id: at(planted(world)),
  ...buyingPlan(which)(world),
});
const PAID_BRANCH = (w: PlantedWorld) => w.payouts.received.branch;
const FIRST_BRANCH = (w: PlantedWorld) => w.shops.branch;
const PLACE_BRANCH = (w: PlantedWorld) => w.requests.branch;
/**
 * « Répondre avec ce plan » (proposeBranchCampaign; M23; FQ185): the offer `which` answers the Plan d'achat `to`, under a
 * fresh key; that key and body sent just before; that key sent before with another offer; or without a key.
 */
const proposes =
  (
    to: PlantedBuyingPlan | "unknown",
    which: PlantedPlan | "unknown" = "shown",
    kind: "fresh" | "replay" | "mismatch" | "keyless" = "fresh",
  ) =>
  async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const { headers } = keyed(kind === "keyless");
    const body = { campaign_id: which === "unknown" ? unknownId("pl") : w.campaigns[which] };
    if (role === "staff.owner" && (kind === "replay" || kind === "mismatch")) {
      const { buying_plan_id: planId } = buyingPlan(to)(world);
      const first = await inject({
        ...{ method: "POST", url: `/v1/branches/${PAID_BRANCH(w)}/buying-plans/${planId}/proposals` },
        headers: { authorization: `Bearer ${credentials?.access ?? ""}`, ...headers },
        ...{ payload: { campaign_id: w.campaigns.shown }, as: { role, audience: "branch" } },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: ${role}'s first answer answered ${first.body}`);
    }
    return { body, headers };
  };
/** « Rejoindre le plan », « Modifier » and « Quitter le plan » of `which`, each at the version they hold or `version`. */
const membership =
  (
    which: PlantedBuyingPlan | "unknown",
    zones?: "one" | "both" | "elsewhere" | "theirs",
    version?: number,
    turns?: number,
  ) =>
  async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    if (!isPerson(role)) return { headers: { "if-match": current(1) }, ...(zones ? { body: { zone_ids: [] } } : {}) };
    if (turns !== undefined) await w.readLimit(role, turns, "buying_plan_members");
    const held = which === "unknown" ? 1 : await w.membershipVersion(role, w.buyingPlans[which]);
    const { quietZone } = w.buyingPlans;
    const [near, far] = w.buyingPlans.zones;
    const chosen = { one: [near], both: [near, far], elsewhere: [near, unknownId("zon")], theirs: [quietZone] };
    return {
      ...(zones === undefined ? {} : { body: { zone_ids: chosen[zones] } }),
      headers: { "if-match": current(version ?? held) },
    };
  };
/**
 * « Publier le plan » (B32) for the world's product `which`, under the name each caller's account says: `fresh`; that key
 * and body sent just before; that key sent before with another body; or without a key.
 */
const startsPlan =
  (which: number | "unknown", kind: "fresh" | "replay" | "mismatch" | "keyless" = "fresh") =>
  async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { products, zones } = planted(world).buyingPlans;
    const { headers } = keyed(kind === "keyless");
    const product = which === "unknown" ? { entry_id: unknownId("var"), version: 1 } : products[which];
    const body = {
      product,
      details: [],
      condition: "either",
      desired_xof: 90_000,
      zone_ids: zones,
      creator_name: "Ben",
    };
    if (!credentials || !isPerson(role)) return { body, headers };
    const authorization = { authorization: `Bearer ${credentials.access}` };
    const me = await inject({ method: "GET", url: "/v1/me", headers: authorization });
    const said = { ...body, creator_name: me.json<{ display_name: string }>().display_name };
    if (kind === "fresh" || kind === "keyless") return { body: said, headers };
    const sent = { ...authorization, ...headers };
    const first = await inject({ method: "POST", url: "/v1/buying-plans", headers: sent, payload: said });
    if (first.statusCode !== (role.startsWith("buyer.") ? 201 : 422))
      throw new Error(`privacy: ${role}'s first Plan d'achat answered ${first.body}`);
    return { body: kind === "mismatch" ? { ...said, desired_xof: 80_000 } : said, headers };
  };

/** Who may start a Plan d'achat: the two buyers, who chose their city; the others of the app have none (T18). */
const startersCells = (buyers: Cell): Record<ActiveRole, Cell> => ({
  ...buyingCells(self(422, "ZONE_NOT_ACTIVE")),
  ...{ "buyer.owner": buyers, "buyer.other": buyers },
});

/**
 * « Signaler » a Plan d'achat (B33; FQ186), under a fresh key, that key and body sent just before, or without a key; `turns`
 * says how many reports the account already sent in ten minutes. The note is for Studio's two, on the plan's page alone.
 */
const reportsPlan =
  (which: PlantedBuyingPlan | "unknown", kind: "fresh" | "replay" | "keyless" = "fresh", turns = 0) =>
  async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const label = `what ${role} writes reporting a Plan d'achat (${which}, ${kind})`;
    const note = { ...nameSentinel(label, []), alsoTo: ONE_PLAN_IN_S05 };
    const body = { reason: "contact_details", note: note.name };
    const { headers } = keyed(kind === "keyless");
    if (isPerson(role)) await planted(world).readLimit(role, turns, "buying_plan_reports");
    if (kind === "replay" && credentials && isPerson(role)) {
      const { buying_plan_id: planId } = buyingPlan(which)(world);
      const first = await inject({
        ...{ method: "POST", url: `/v1/buying-plans/${planId}/reports`, payload: body },
        headers: { authorization: `Bearer ${credentials.access}`, ...headers },
      });
      if (first.statusCode !== (role === "plan.creator" ? 403 : 201))
        throw new Error(`privacy: ${role}'s first report of a Plan d'achat answered ${first.body}`);
    }
    return { body, headers, sentinels: [note] };
  };
/**
 * What Studio decides of the Plan d'achat `which` (S05; FQ186) at the version it stands at, or `version`: `keep` the one
 * of the two reports planted that `naming` says, or `remove` the plan, for a reason of the caller's own.
 */
const plansDecided =
  (
    which: PlantedBuyingPlan | "unknown",
    outcome: "kept" | "removed",
    naming: 0 | 1,
    { keyless = false, version }: { keyless?: boolean; version?: number } = {},
  ) =>
  async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const label = `why ${role} would leave ${which} ${outcome}${keyless ? ", keyless" : ""}`;
    const why = { ...nameSentinel(label, []), alsoTo: ONE_PLAN_IN_S05 };
    const now = which === "unknown" ? 1 : await w.studioPlanVersion(w.buyingPlans[which]);
    return {
      body: { outcome, report_ids: [w.buyingPlans.reports[naming]], reason: why.name },
      headers: { ...keyed(keyless).headers, "if-match": current(version ?? now) },
      sentinels: [why],
    };
  };

/** What Studio decides of a plan (S06), each caller for a reason of theirs, which Studio alone reads here. */
const planDecided =
  (decision: "stop" | "resume" | "cancel", keyless = false) =>
  ({ role }: CellContext): Promise<Prepared> => {
    const why = { ...nameSentinel(`why ${role} would ${decision} a plan`, []), alsoTo: ONE_PLAN_IN_S06 };
    // What the page said a cancellation gives back: more than this plan's few places hold (T54).
    const read = decision === "cancel" ? { seen: { buyers: 100, pieces: 100, back_xof: 100_000_000 } } : {};
    return Promise.resolve({ body: { decision, reason: why.name, ...read }, ...keyed(keyless), sentinels: [why] });
  };

/** A Plan d'offre's draft (previewBranchCampaign): ten pieces of what `sells` names, two prices, a deposit, days ahead. */
function campaignDraft(sells: (w: ReturnType<typeof planted>) => string) {
  return ({ world }: CellContext): Promise<Prepared> => {
    const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString();
    const tiers = [
      { from: 1, unit_xof: 90_000 },
      { from: 5, unit_xof: 80_000 },
    ];
    return Promise.resolve({
      body: {
        registration_id: sells(planted(world)),
        terms: {
          ...{ places: 10, minimum: 2, warranty_months: 6, tiers, upfront: "deposit", deposit_xof: 20_000 },
          starting_xof: 120_000,
          ...{ closes_at: day(5), pickup_from: day(7).slice(0, 10), pickup_until: day(14).slice(0, 10) },
        },
      },
    });
  };
}

/** A fresh Idempotency-Key, unless `keyless`. */
function keyed(keyless: boolean): { key: string; headers: Record<string, string> } {
  const key = randomUUID();
  return { key, headers: keyless ? {} : { "idempotency-key": key } };
}

/**
 * A registration by the cell's caller, after the steps `kind` names: the same key and body sent
 * before (a replay), the same key with another business name, or none. Its names are the caller's
 * own to read back; its business number no one's (the answer carries its last two digits).
 */
function registrationRequest(kind: "fresh" | "replay" | "mismatch" | "archived" | "number" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    // A merchant's name is in Studio's list of shops too (S03).
    const name = nameSentinel(`the business name ${role} registers (${kind})`, [role, ...DOSSIER_READERS]);
    const branch = nameSentinel(`the branch ${role} registers (${kind})`, [role, ...BRANCH_REF_READERS]);
    const phone = phoneSentinel(`the business number ${role} registers (${kind})`);
    const inName = phoneSentinel(`a number in the business name ${role} registers`);
    const sentinels: Sentinel[] = [name, branch, phone, inName];
    const body = (businessName: string) => ({
      business_name: businessName,
      business_phone: phone.e164,
      category_ids: [world.ids.category],
      first_branch: {
        name: branch.name,
        address: "Rue 12",
        hours: [{ day: "monday", opens: "08:00", closes: "19:00" }],
        zone_id: kind === "archived" ? w.shops.archived : world.ids.zone,
      },
    });
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && isPerson(role)) {
      const first = nameSentinel(`the first business name ${role} registers under the key`, [role, ...DOSSIER_READERS]);
      sentinels.push(first);
      await inject({
        method: "POST",
        url: "/v1/merchants",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body(kind === "replay" ? name.name : first.name),
        as: { role, audience: "owner" },
      });
    }
    return { body: body(kind === "number" ? `Boutique ${inName.e164}` : name.name), headers, sentinels };
  };
}

/** A change to the world's merchant: a new business name for its staff to read, at `version`. */
function merchantChange(version: (current: number) => string | undefined, number = false) {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const name = nameSentinel("a business name the owner sets", [...MERCHANT_STAFF, ...DOSSIER_READERS]);
    const inName = phoneSentinel("a number in a business name");
    const ifMatch = version(await w.merchantVersion());
    return {
      body: { business_name: number ? `Boutique ${inName.e164}` : name.name },
      ...(ifMatch === undefined ? {} : { headers: { "if-match": ifMatch } }),
      sentinels: [name, inName],
    };
  };
}

/**
 * A branch for `merchant` (the world's, unless named), after the steps `kind` names; its name for the
 * owner alone, and Studio's admin in a preview of its zone.
 */
function branchRequest(
  kind: "fresh" | "replay" | "archived" | "number" | "keyless",
  merchant: (w: ReturnType<typeof planted>) => string = (w) => w.shops.merchant,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const name = nameSentinel(`a branch the owner adds (${kind})`, ["staff.owner", ...BRANCH_REF_READERS]);
    const inAddress = phoneSentinel("a number in a branch's address");
    const body = {
      name: name.name,
      address: kind === "number" ? `Rue 12, ${inAddress.e164}` : "Rue 12",
      hours: [],
      zone_id: kind === "archived" ? w.shops.archived : world.ids.zone,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && isPerson(role)) {
      await inject({
        method: "POST",
        url: `/v1/merchants/${merchant(w)}/branches`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "branch" },
      });
    }
    return { body, headers, sentinels: [name, inAddress] };
  };
}

/**
 * The cells of an upload for the world's merchant (ADR-010): `allowed` for the owner, and for the
 * managers when `manager` (a photo: `manage_branches` at the first branch or the suspended one,
 * FQ35; a suspended branch keeps its staff's rights, only its features are off); the merchant's
 * other staff FORBIDDEN; anyone else NOT_FOUND, as for a missing merchant (T7).
 */
function uploadCells(owner: Cell, manager: Cell = FORBIDDEN_PRO): Record<ActiveRole, Cell> {
  return shopCells({
    "staff.owner": owner,
    "staff.manager": manager,
    "staff.finance": FORBIDDEN_PRO,
    "seller.eligible_branch": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
    "cashier.other_branch": FORBIDDEN_PRO,
    "staff.suspended_branch": manager,
  });
}

/**
 * A request for a signed upload URL for `merchant` (the world's, unless named): a photo, an offer's photo
 * of the actual item (slice 4), a shop's own photo of a product (ADR-104), a verification document's PDF, or a
 * PDF named a photo; with a fresh key, none, or the key and body the caller sent just before (a replay signs a
 * fresh URL for the same upload).
 */
function uploadRequest(
  kind: "photo" | "offer_photo" | "product_photo" | "document" | "pdf_photo" | "replay" | "keyless",
  merchant: (w: ReturnType<typeof planted>) => string = (w) => w.shops.merchant,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const body = {
      purpose:
        kind === "document"
          ? "verification_document"
          : kind === "offer_photo" || kind === "product_photo"
            ? kind
            : "branch_photo",
      content_type: kind === "document" || kind === "pdf_photo" ? "application/pdf" : "image/jpeg",
      byte_size: 120_000,
      merchant_id: merchant(w),
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && isPerson(role)) {
      await inject({
        method: "POST",
        url: "/v1/uploads",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "self" },
      });
    }
    return { body, headers };
  };
}

/** A recording to send for the branch the path names (createShopRecording), as `kind` names it (`uploadRequest`). */
function recordingRequest(kind: "fresh" | "replay" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const body = { content_type: "audio/mp4", byte_size: 120_000 };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && isPerson(role)) {
      await inject({
        method: "POST",
        url: `/v1/branches/${planted(world).shops.branch}/recordings`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "self" },
      });
    }
    return { body, headers };
  };
}

/** A recording of a branch's (the first, unless named), for the path. */
const soundAt =
  (
    recording: (w: ReturnType<typeof planted>) => string,
    branch: (w: ReturnType<typeof planted>) => string = (w) => w.shops.branch,
  ) =>
  (world: World) => ({ branch_id: branch(planted(world)), recording_id: recording(planted(world)) });

/**
 * A change to a branch (the first, unless named): a new landmark for `readers`, at `version`, or a
 * phone number in its name.
 */
function branchChange(
  version: (current: number) => string | undefined,
  options: { number?: boolean; branch?: (w: ReturnType<typeof planted>) => string; readers?: readonly Role[] } = {},
) {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const landmark = nameSentinel("a landmark a branch's managers set", options.readers ?? FIRST_BRANCH_STAFF);
    const inName = phoneSentinel("a number in a branch's name");
    const ifMatch = version(await w.branchVersion(options.branch?.(w) ?? w.shops.branch));
    return {
      body: options.number ? { name: `Boutique ${inName.e164}` } : { landmark: landmark.name },
      ...(ifMatch === undefined ? {} : { headers: { "if-match": ifMatch } }),
      sentinels: [landmark, inName],
    };
  };
}

/**
 * A change of what the second branch says of itself, at its current version (`presentation`; ADR-099): a note for its
 * staff, or one with a phone number in it.
 */
function presentationChange(options: { number?: boolean } = {}) {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const note = nameSentinel("what a branch's managers say of it", SECOND_BRANCH_STAFF);
    const inNote = phoneSentinel("a number in what a branch says of itself");
    return {
      body: { presentation: { note: options.number ? `Appelez le ${inNote.e164}` : note.name } },
      headers: { "if-match": current(await w.branchVersion(w.shops.otherBranch)) },
      sentinels: [note, inNote],
    };
  };
}

/**
 * A change of the first branch's photos at its current version: its photo kept, and a fresh one of
 * the caller's own attached (the owner's, for a caller who may not attach), its id for the branch's
 * readers.
 */
function photoChange() {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const fresh = await w.freshPhoto(role);
    return {
      body: { photo_upload_ids: [w.shops.uploads.photo, fresh] },
      headers: { "if-match": `"${String(await w.branchVersion(w.shops.branch))}"` },
      sentinels: [{ label: "a fresh photo's id", forms: [fresh], visibleTo: FIRST_BRANCH_STAFF }],
    };
  };
}

const current = (version: number) => `"${String(version)}"`;
const another = (version: number) => `"${String(version + 1)}"`;
const unknownId = (prefix: string) => random(prefix);

/** A reason an operator types: kept in the history, which Studio's admin and support read (S01). */
function reasonSentinel(label: string): Sentinel & { name: string } {
  return nameSentinel(label, ["studio.admin", "studio.support"]);
}

const AS_ADMIN = { role: "studio.admin", audience: "studio" } as const;

/** The world's admin's token: the cell's own session for the admin, a fresh one otherwise, planted. */
async function adminToken(context: CellContext): Promise<{ token: string; sentinels: Sentinel[] }> {
  if (context.role === "studio.admin" && context.credentials)
    return { token: context.credentials.access, sentinels: [] };
  const session = await context.world.session("studio.admin");
  if (!session) throw new Error("privacy: the world has no admin session");
  return {
    token: session.access,
    sentinels: [
      hidden("the admin's access token", session.access),
      hidden("the admin's refresh token", session.refresh),
    ],
  };
}

/** A step: the world's admin previews archiving a fresh zone; answers the preview's id. */
async function adminPreview(context: CellContext, token: string): Promise<string> {
  const zone = await planted(context.world).freshZone();
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/geography-previews",
    headers: { authorization: `Bearer ${token}` },
    payload: { action: "archive_zone", target_id: zone },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 200) throw new Error(`privacy: the admin's preview answered ${String(answer.statusCode)}`);
  return answer.json<Record<string, unknown>>()["preview_id"] as string;
}

/** A step: the world's admin applies a preview with a reason, under a key. */
async function adminApply(context: CellContext, token: string, previewId: string, reason: string, key: string) {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/geography-changes",
    headers: { authorization: `Bearer ${token}`, "idempotency-key": key },
    payload: { preview_id: previewId, reason },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's change answered ${String(answer.statusCode)}`);
}

/**
 * An apply of a preview of the world's admin's, with a planted reason, after the steps `kind` names:
 * the same key and body applied before (a replay), the same key with another reason, another change
 * since the preview (the geography moved), another operator's preview, or no key.
 */
function applyRequest(kind: "fresh" | "replay" | "mismatch" | "moved" | "foreign" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const admin = await adminToken(context);
    const reason = reasonSentinel(`the reason sent (${kind})`);
    const sentinels: Sentinel[] = [...admin.sentinels, reason];
    const previewId =
      kind === "foreign" ? await planted(context.world).foreignPreview() : await adminPreview(context, admin.token);
    const key = randomUUID();
    if (kind === "replay") await adminApply(context, admin.token, previewId, reason.name, key);
    if (kind === "mismatch") {
      const first = reasonSentinel("the first reason under the key");
      sentinels.push(first);
      await adminApply(context, admin.token, previewId, first.name, key);
    }
    if (kind === "moved") {
      const other = reasonSentinel("the reason of the change since");
      sentinels.push(other);
      await adminApply(context, admin.token, await adminPreview(context, admin.token), other.name, randomUUID());
    }
    return {
      body: { preview_id: previewId, reason: reason.name },
      ...(kind === "keyless" ? {} : { headers: { "idempotency-key": key } }),
      sentinels,
    };
  };
}

/** A preview of a fresh zone's archive, of an unknown zone, or of opening an open zone. */
function previewRequest(target: "fresh" | "unknown" | "open" | "shops") {
  return async ({ world }: CellContext): Promise<Prepared> => {
    if (target === "unknown") {
      return { body: { action: "archive_zone", target_id: random("zon") } };
    }
    // The zone the shops' branches are in: the preview names them (affected_branches), for the admin.
    if (target === "shops") return { body: { action: "archive_zone", target_id: world.ids.zone } };
    const zone = await planted(world).freshZone();
    return { body: { action: target === "open" ? "activate_zone" : "archive_zone", target_id: zone } };
  };
}

/**
 * A submission of a merchant's verification (submitVerification; spec §18), as `kind` names it: the
 * owner's second merchant, complete, sent under a key the owner sent it under just before (a
 * replay: the step submits it, the cell's request replays it), or again under a fresh key once it's
 * submitted; the world's merchant with nothing more (incomplete), an identity document named with
 * a branch, or no key. A note goes with each, for Studio's dossier readers alone.
 */
function submissionRequest(kind: "replay" | "again" | "incomplete" | "misplaced" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const note = nameSentinel(`a note to Studio with a submission (${kind})`, DOSSIER_READERS);
    const documents =
      kind === "misplaced"
        ? [{ upload_id: w.shops.uploads.ownerReady, kind: "identity_document", branch_id: w.shops.branch }]
        : [];
    const body = { note: note.name, documents };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "staff.owner" && credentials) {
      await inject({
        method: "POST",
        url: `/v1/merchants/${w.shops.ready}/verification-submissions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "owner" },
      });
    }
    return { body, headers, sentinels: [note] };
  };
}

/** An address with its own check (FQ146), for the path. */
function addressAt(which: "ready" | "asked" | "review" | "approve" | "replay") {
  return (world: World) => ({ branch_id: planted(world).shops.addresses[which].branch });
}

/**
 * An address sent for its own check (submitBranchCheck; FQ146), as `kind` names it: the owner's, complete, sent under a
 * key they sent it under just before (a replay: the step sends it, the cell's request replays it); one with nothing
 * more; or without a key. A note goes with each, for Studio's dossier readers alone.
 */
function addressRequest(kind: "replay" | "plain" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const note = nameSentinel(`a note to Studio with an address (${kind})`, DOSSIER_READERS);
    const body = { note: note.name, document_upload_ids: [] };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "staff.owner" && credentials) {
      await inject({
        method: "POST",
        url: `/v1/branches/${planted(world).shops.addresses.ready.branch}/check-submissions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "owner" },
      });
    }
    return { body, headers, sentinels: [note] };
  };
}

/** The first branch's money (M18): its owner's and its finance's; its other staff FORBIDDEN; to anyone else it isn't there. The shop that's paid has `paidCells`. */
const moneyCells = (allowed: Cell) =>
  shopCells({
    "staff.owner": allowed,
    "staff.finance": allowed,
    "staff.manager": FORBIDDEN_PRO,
    "seller.eligible_branch": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
/** The second's, whose cashier alone is told it's not theirs; the first's finance reads nothing of it (T20). */
const secondMoneyCells = (owner: Cell) => shopCells({ "staff.owner": owner, "cashier.other_branch": FORBIDDEN_PRO });

/** A shop's payout account (M18; FQ129): the owner's shop that's paid, the world's, which Studio hasn't approved, or none. */
const accountAt = (which: "paid" | "merchant" | "competitor" | "unknown") => (world: World) => ({
  merchant_id: which === "unknown" ? unknownId("mer") : planted(world).shops[which],
});
/** The cells of the shop that's paid: its owner's, and the finance staff's at its branch; to anyone else it isn't there. */
const paidCells = (owner: Cell, finance: Cell = FORBIDDEN_PRO) =>
  shopCells({ "staff.owner": owner, "staff.finance": finance });

/** The code that changes it, asked for by the cell's caller (requestPayoutAccountCode; T21): the first, or one too soon. */
function accountCode(kind: "first" | "again") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const installation = w.installation();
    const body = { installation_id: installation.id };
    if (kind === "again" && role === "staff.owner" && credentials)
      await inject({
        method: "POST",
        url: `/v1/merchants/${w.shops.paid}/payout-account/codes`,
        headers: { authorization: `Bearer ${credentials.access}` },
        payload: body,
        as: { role, audience: "self" },
      });
    return { body, sentinels: [installation] };
  };
}

/**
 * Another account, by the cell's caller (changePayoutAccount; T13, T54): with a code of the owner's, right, wrong or used
 * already; under a key sent just before; on a network that isn't offered; or without a key. No answer or log line has the
 * number or the code.
 */
function accountChange(kind: "right" | "replay" | "wrong" | "used" | "network" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const installation = w.installation();
    const phone = phoneSentinel(`a payout account's number, given as ${role} (${kind})`);
    const sent = await w.payoutCode(installation.id, kind === "used");
    const body = {
      challenge_id: sent.challenge_id,
      code: kind === "wrong" ? wrongCode(sent.code) : sent.code,
      installation_id: installation.id,
      network_id: kind === "network" ? "reseau_b" : "reseau_a",
      holder: "owner",
      phone: phone.e164,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "staff.owner" && credentials)
      await inject({
        method: "POST",
        url: `/v1/merchants/${w.shops.paid}/payout-account/changes`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "branch" },
      });
    return { body, headers, sentinels: [phone, installation, hidden("a payout account's code", sent.code)] };
  };
}

/** Where an owner's verified name may be read: by administration alone, on the dossier's page and in what writes it (T9). */
const OWNER_NAME_READERS = {
  roles: ["studio.admin"],
  onlyIn: ["decideVerification", "recordVerifiedOwnerName", "getStudioVerification"],
} as const;

/** A dossier's verification, for the path. */
function dossierAt(which: "review" | "approve" | "named" | "replay") {
  return (world: World) => ({ verification_id: planted(world).shops.dossiers[which].verification });
}

/**
 * A decision on a dossier (decideVerification; spec §19), at its current version unless `kind` says
 * otherwise: an approval, one with the owner's name, a rejection (of one already decided), a request for information sent
 * under a key the admin sent it under just before (a replay: the step decides, the cell's request
 * replays), at another version, a restriction of all three activities, without If-Match, or without
 * a key. The reason is in the history, which Studio's admin and support read.
 */
function decisionRequest(
  which: "review" | "approve" | "named" | "replay",
  kind: "approve" | "named" | "reject" | "replay" | "stale" | "everything" | "unmatched" | "keyless",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.shops.dossiers[which].verification;
    const reason = reasonSentinel(`a decision's reason (${kind})`);
    const owner = {
      ...nameSentinel(`an owner's verified name, given with a decision by ${role}`, []),
      alsoTo: OWNER_NAME_READERS,
    };
    const activities = ["answer_requests", "confirm_daily_prices", "offer_plans"];
    const approval = { decision: "approve", permitted_activities: activities, reason: reason.name };
    const body =
      kind === "approve" || kind === "named"
        ? { ...approval, ...(kind === "named" ? { owner_name: owner.name } : {}) }
        : kind === "replay"
          ? { decision: "request_information", requested_items: ["identity_document"], reason: reason.name }
          : kind === "everything"
            ? { decision: "restrict", permitted_activities: activities, reason: reason.name }
            : { decision: "reject", reason: reason.name };
    const version = await w.verificationVersion(id);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "studio.admin" && credentials) {
      await inject({
        method: "POST",
        url: `/v1/studio/verifications/${id}/decisions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [reason, ...(kind === "named" ? [owner] : [])] };
  };
}

/**
 * An answer on an address's own check (decideBranchCheck; FQ146), at its current version unless `kind` says otherwise:
 * an approval, a refusal (of one already answered), a request for more sent under a key the admin sent it under just
 * before, at another version, without If-Match, or without a key. Why is in the history, which Studio's admin and
 * support read.
 */
function addressDecision(
  which: "review" | "approve" | "replay" | "ready",
  kind: "approve" | "reject" | "replay" | "stale" | "unmatched" | "keyless",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.shops.addresses[which].branch;
    const reason = reasonSentinel(`why Studio answers so of an address (${kind})`);
    const body =
      kind === "approve"
        ? { decision: "approve", reason: reason.name }
        : kind === "replay"
          ? { decision: "request_information", requested_items: ["branch_photo"], reason: reason.name }
          : { decision: "reject", reason: reason.name };
    const version = await w.checkVersion(id);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "studio.admin" && credentials) {
      await inject({
        method: "POST",
        url: `/v1/studio/branch-checks/${id}/decisions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [reason] };
  };
}

/**
 * The owner's name Mon Bro verified, written down (recordVerifiedOwnerName; FQ129; T9) for the approved dossier or the one
 * not decided yet: with a reason, without one, at another version, without If-Match, or without a key. The name, and why
 * it was corrected, are administration's alone.
 */
function ownerNameRequest(
  which: "review" | "approve" | "unknown",
  kind: "first" | "corrected" | "stale" | "unmatched" | "keyless" = "first",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const readers = { alsoTo: OWNER_NAME_READERS };
    const name = { ...nameSentinel(`an owner's verified name, by ${role} (${kind})`, []), ...readers };
    const reason = { ...nameSentinel(`why ${role} corrects an owner's name`, []), ...readers };
    const body = { owner_name: name.name, ...(kind === "corrected" ? { reason: reason.name } : {}) };
    const version = which === "unknown" ? 1 : await w.verificationVersion(w.shops.dossiers[which].verification);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return { body, headers: { ...keyed(kind === "keyless").headers, ...ifMatch }, sentinels: [name, reason] };
  };
}

/** A reason to read a document: audited, and in no answer. */
function readRequest() {
  return (): Promise<Prepared> => {
    const reason = nameSentinel("a reason to read a document", []);
    return Promise.resolve({ body: { reason: reason.name }, sentinels: [reason] });
  };
}

/** Where a proposal is made, and who reads what it names: the branch's staff and Studio's admin. */
interface ProposalAt {
  readonly branch: (w: ReturnType<typeof planted>) => string;
  readonly readers: readonly Role[];
}
const AT_FIRST: ProposalAt = { branch: (w) => w.shops.branch, readers: [...FIRST_BRANCH_STAFF, ...PROPOSAL_READERS] };
const AT_SECOND: ProposalAt = {
  branch: (w) => w.shops.otherBranch,
  readers: [...SECOND_BRANCH_STAFF, ...PROPOSAL_READERS],
};
const AT_COMPETITOR: ProposalAt = {
  branch: (w) => w.shops.competitorBranch,
  readers: ["seller.competing_branch", ...PROPOSAL_READERS],
};
const AT_SUSPENDED: ProposalAt = {
  branch: (w) => w.shops.suspendedBranch,
  readers: [...SUSPENDED_BRANCH_STAFF, ...PROPOSAL_READERS],
};
const AT_UNKNOWN: ProposalAt = { branch: () => random("brn"), readers: [] };

/** Who holds a catalog task at the first branch (decide.ts CATALOG_TASKS): the owner, the manager, the sales clerk. */
const FIRST_PROPOSERS: readonly ActiveRole[] = ["staff.owner", "staff.manager", "seller.eligible_branch"];

/**
 * The cells of a proposal at the merchant's first branch (proposeVariant; T20): `allowed` for whoever
 * holds a catalog task there (`seller` for the sales clerk, if it differs); its cashier and finance,
 * who hold none, FORBIDDEN; anyone else NOT_FOUND, as for a missing branch (T7).
 */
function proposerCells(allowed: Cell, seller: Cell = allowed): Record<ActiveRole, Cell> {
  return shopCells({
    "staff.owner": allowed,
    "staff.manager": allowed,
    "seller.eligible_branch": seller,
    "staff.finance": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
}

/**
 * A proposal of a missing product (proposeVariant; M07) at `at`, as `kind` names it: fresh, the same
 * key and body sent just before (a replay: the step proposes, the cell's request replays), with a
 * fresh catalog photo of the caller's own (the owner's, for a caller who may not upload one), a
 * colleague's, one attached to another proposal, a phone number in the product's name, in an unknown
 * category, or without a key. The product's name is for
 * the branch's staff and Studio's admin; the note for Studio's admin alone.
 */
function proposalRequest(
  kind: "fresh" | "replay" | "photo" | "colleague" | "attached" | "number" | "category" | "keyless" | "described",
  at = AT_FIRST,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const name = nameSentinel(`a product ${role} proposes (${kind})`, at.readers);
    const note = nameSentinel(`a note to Studio with a proposal (${kind})`, PROPOSAL_READERS);
    const inName = phoneSentinel("a number in a proposed product's name");
    const sentinels: Sentinel[] = [name, note, inName];
    const photos: string[] = [];
    if (kind === "photo" || kind === "colleague") {
      const photo = await w.freshCatalogPhoto(role, kind === "photo" ? "own" : "colleague");
      photos.push(photo);
      // A colleague's photo is refused, so it's in no answer; the caller's own, in the branch's.
      sentinels.push({
        label: `a fresh catalog photo's id (${kind})`,
        forms: [photo],
        visibleTo: kind === "photo" ? at.readers : [],
      });
    }
    // The proposal to read's photo, already attached: refused as missing, whoever names it.
    if (kind === "attached") photos.push(w.catalog.photo);
    // Since slice 2d: described by its model, barcode and the category's attribute, used, with the
    // shop's consent (cat §6.1, §6.2), each for the branch's staff and Studio's admin.
    const model = nameSentinel(`a proposed product's model (${kind})`, at.readers);
    // Its barcode in digits 1 to 5, so neither a planted sign-in code (`plantedCode`: 6 to 9 first) nor a
    // planted number (`phoneSentinel`: 00 in each of its forms) sits inside it by chance, and a 9 in its
    // middle, so no run of eight is a planted price (`priceSentinel`) or budget either.
    const barcode = Array.from(randomBytes(13), (byte, at) => (at === 6 ? "9" : String(1 + (byte % 5)))).join("");
    const gtin: Sentinel = { label: `a proposed product's barcode (${kind})`, forms: [barcode], visibleTo: at.readers };
    if (kind === "described") sentinels.push(model, gtin);
    const body = {
      branch_id: at.branch(w),
      proposed: {
        category_id: kind === "category" ? random("cat") : world.ids.category,
        product_name: kind === "number" ? `Riz ${inName.e164}` : name.name,
        pack: { count: 1 },
        specs: [],
        ...(kind === "described"
          ? {
              model: model.name,
              gtin: barcode,
              attributes: [{ type: "number", key: "ecran_pouces", value: 43 }],
            }
          : {}),
      },
      ...(kind === "described" ? { condition: "used", register_if_approved: true } : {}),
      ...(photos.length === 0 ? {} : { photo_upload_ids: photos }),
      note: note.name,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && FIRST_PROPOSERS.includes(role)) {
      await inject({
        method: "POST",
        url: "/v1/catalog/proposals",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "branch" },
      });
    }
    return { body, headers, sentinels };
  };
}

/** A proposal of the world's, for the path. */
function proposalAt(which: keyof Proposals) {
  return (world: World) => ({ proposal_id: planted(world).catalog.proposals[which] });
}

/**
 * A decision on a proposal (decideCatalogProposal; S02), as `kind` names it: an accept, a match to
 * the world's active variant, a rejection, a rejection sent under a key the admin sent it under just
 * before (a replay: the step decides, the cell's request replays), or a rejection without a key. A
 * rejection's reason is for the branch's staff and Studio's admin; an accept's or a match's, for
 * Studio's admin alone (the branch's answers leave it out).
 */
function catalogDecision(which: keyof Proposals, kind: "accept" | "match" | "reject" | "replay" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.catalog.proposals[which];
    const rejection = kind === "reject" || kind === "replay" || kind === "keyless";
    const reason = nameSentinel(
      `a proposal's decision's reason (${kind})`,
      rejection ? AT_FIRST.readers : PROPOSAL_READERS,
    );
    const body =
      kind === "accept"
        ? { outcome: "accept", reason: reason.name }
        : kind === "match"
          ? { outcome: "match", variant_id: w.catalog.variant, reason: reason.name }
          : { outcome: "reject", reason: reason.name };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "studio.admin" && credentials) {
      await inject({
        method: "POST",
        url: `/v1/studio/catalog-proposals/${id}/decisions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: AS_ADMIN,
      });
    }
    return { body, headers, sentinels: [reason] };
  };
}

/**
 * A step (slice 2d): the world's admin asks the shop about a proposal waiting for Studio, at the
 * version it has now (decideCatalogSubmission; S02), so a cell may answer it. Its message is for the
 * branch's staff and Studio's admin; Studio's own note for the admin alone.
 */
async function adminAsks(context: CellContext, proposalId: string, version: number): Promise<Sentinel[]> {
  const admin = await adminToken(context);
  const message = nameSentinel("Studio's request to a shop, sent before a cell", AT_FIRST.readers);
  const own = nameSentinel("Studio's own note on a request, sent before a cell", PROPOSAL_READERS);
  const answer = await context.inject({
    method: "POST",
    url: `/v1/studio/catalog-proposals/${proposalId}/reviews`,
    headers: { authorization: `Bearer ${admin.token}`, "idempotency-key": randomUUID(), "if-match": current(version) },
    payload: { outcome: "request_information", message: message.name, reason: own.name },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's request answered ${answer.body}`);
  return [...admin.sentinels, message, own];
}

/**
 * Studio's decision on a shop's proposal (decideCatalogSubmission; S02; cat §6.1, §6.2), at the
 * version the proposal has now, as `kind` names it: an approval as the world's variant registered
 * nowhere (`catalog.approvable`), which the shop's consent registers; a request for information; a rejection; a rejection sent under
 * a key the admin sent it under just before (a replay); a rejection at a version the proposal hasn't
 * reached, without `If-Match` or without a key; or an approval naming a family. A rejection's reason
 * and a request's message are for the branch's staff and Studio's admin; Studio's own note on an
 * approval or a request, for the admin alone.
 */
function submissionDecision(
  which: keyof Proposals,
  kind: "approve" | "request" | "reject" | "replay" | "stale" | "unmatched" | "keyless" | "family",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.catalog.proposals[which];
    const { version } = await w.proposalState(id);
    const own = kind === "approve" || kind === "request" || kind === "family";
    const reason = nameSentinel(`a submission's decision's note (${kind})`, own ? PROPOSAL_READERS : AT_FIRST.readers);
    const message = nameSentinel(`a submission's request to its shop (${kind})`, AT_FIRST.readers);
    const body =
      kind === "approve" || kind === "family"
        ? {
            outcome: "approve",
            entry_id: kind === "family" ? w.entries.family : w.catalog.approvable,
            as_described: true,
            reason: reason.name,
          }
        : kind === "request"
          ? { outcome: "request_information", message: message.name, reason: reason.name }
          : { outcome: "reject", reason: reason.name };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const first = await inject({
        method: "POST",
        url: `/v1/studio/catalog-proposals/${id}/reviews`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the admin's rejection answered ${first.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [reason, message] };
  };
}

/**
 * The shop's answer to Studio's request (answerCatalogProposal; M07; cat §6.1), at the version the
 * proposal has now, with the product described again, as `kind` names it: fresh, or under a key sent
 * just before with the same body (a replay), each for a caller who may answer after the admin asks
 * again if an earlier cell's answer sent it back to Studio (`adminAsks`); at a version the proposal
 * hasn't reached; without `If-Match` or a key; as it is, whatever its state (`as_is`); or naming another
 * branch than the proposal's own (`elsewhere`, T20). The message and the corrected description, its model
 * and attribute included, are for the branch's staff and Studio's admin.
 */
function answerRequest(
  which: keyof Proposals,
  kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless" | "as_is" | "elsewhere",
) {
  return async (context: CellContext): Promise<Prepared> => {
    const { world, role, credentials, inject } = context;
    const w = planted(world);
    const id = w.catalog.proposals[which];
    const sentinels: Sentinel[] = [];
    let now = await w.proposalState(id);
    const answering = (kind === "fresh" || kind === "replay") && FIRST_PROPOSERS.includes(role);
    if (answering && now.status === "submitted") {
      sentinels.push(...(await adminAsks(context, id, now.version)));
      now = await w.proposalState(id);
    }
    const message = nameSentinel(`a shop's answer to Studio (${kind})`, AT_FIRST.readers);
    const corrected = nameSentinel(`a product described again (${kind})`, AT_FIRST.readers);
    const model = nameSentinel(`a model described again (${kind})`, AT_FIRST.readers);
    sentinels.push(message, corrected, model);
    const body = {
      branch_id: kind === "elsewhere" ? w.shops.otherBranch : now.branch,
      message: message.name,
      proposed: {
        category_id: world.ids.category,
        product_name: corrected.name,
        model: model.name,
        pack: { count: 1 },
        specs: [],
        attributes: [{ type: "number", key: "ecran_pouces", value: 50 }],
      },
    };
    const version = now.version;
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && answering && credentials) {
      const first = await inject({
        method: "POST",
        url: `/v1/catalog/proposals/${id}/answers`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: { role, audience: "branch" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: ${role}'s first answer answered ${first.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels };
  };
}

/**
 * A withdrawal (withdrawCatalogProposal; cat §6.1) from the proposal's branch at the version it has now,
 * at another, or without `If-Match` or a key; or from another branch (`elsewhere`, T20).
 */
function withdrawalRequest(which: keyof Proposals, kind: "current" | "stale" | "unmatched" | "keyless" | "elsewhere") {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const { version, branch } = await w.proposalState(w.catalog.proposals[which]);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const body = { branch_id: kind === "elsewhere" ? w.shops.otherBranch : branch };
    return { body, headers: { ...keyed(kind === "keyless").headers, ...ifMatch } };
  };
}

/** Where a proposal's readers read it (getCatalogProposal): the staff of the branch it came from (T20). */
const FIRST_READS = (cell: Cell) => shopCells(Object.fromEntries(FIRST_BRANCH_STAFF.map((role) => [role, cell])));

/** Of those who may move a proposal at the first branch, the one whose cell runs first. */
const FIRST_PROPOSER: ActiveRole = (() => {
  const first = ACTIVE_ROLES.find((role) => FIRST_PROPOSERS.includes(role));
  if (first === undefined) throw new Error("privacy: no role may move a proposal at the first branch");
  return first;
})();

/** Who reads what the owning buyer suggests: that buyer and Studio's admin, never a shop (cat §6.3). */
const OWNER_SUGGESTS: readonly Role[] = ["buyer.owner", "studio.admin"];

const NOT_FOUND_SELF = self(404, "NOT_FOUND");

/**
 * The cells of a buyer's own suggestion (T7): the owning buyer `owner`, the other buyer `other`, and
 * every other person NOT_FOUND, as for a missing one; the guest and Studio's sessions UNAUTHENTICATED
 * (it's the app's).
 */
function buyerCells(owner: Cell, other: Cell = NOT_FOUND_SELF): Record<ActiveRole, Cell> {
  return { ...byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED), "buyer.owner": owner, "buyer.other": other };
}

/** A suggestion of the world's, for the path. */
function suggestionAt(which: keyof Suggestions) {
  return (world: World) => ({ suggestion_id: planted(world).suggestions[which] });
}

/**
 * A suggestion by the cell's caller (suggestCatalogProduct; B06; cat §6.3), as `kind` names it: in the
 * world's category; the same from Le Prix du Jour (`priced`); the same key and body sent just before (a
 * replay), or the same key with another name; an email address in the product's name (refused, FQ80); a phone number in its details (kept as
 * written after the app's warning, T14, for the caller and Studio's admin alone); an unknown category;
 * none; or without a key. Its name and details are the caller's and Studio's admin's alone, never a
 * shop's (a staff member suggests as a buyer).
 */
function suggestionRequest(
  kind: "fresh" | "priced" | "replay" | "mismatch" | "email" | "number" | "category" | "uncategorized" | "keyless",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const readers: Role[] = [role, "studio.admin"];
    const name = nameSentinel(`a product ${role} suggests (${kind})`, readers);
    const details = nameSentinel(`what ${role} says of a product they suggest (${kind})`, readers);
    const inDetails = phoneSentinel(`a number in what ${role} says of a product they suggest`, readers);
    const sentinels: Sentinel[] = [name, details, inDetails];
    const body = (productName: string) => ({
      ...(kind === "uncategorized" ? {} : { category_id: kind === "category" ? random("cat") : world.ids.category }),
      product_name: kind === "email" ? `${productName} ${letters(6)}@exemple.bf` : productName,
      details: kind === "number" ? `${details.name}, au ${inDetails.e164}` : details.name,
      ...(kind === "priced" ? { feature: "daily_prices" } : {}),
    });
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && isPerson(role)) {
      const first =
        kind === "replay" ? name : nameSentinel(`the first product ${role} suggests under the key`, readers);
      if (first !== name) sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: "/v1/catalog/suggestions",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body(first.name),
        as: { role, audience: "self" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s first suggestion answered ${answer.body}`);
    }
    return { body: body(name.name), headers, sentinels };
  };
}

/**
 * A step (slice 2d part 2): the world's admin asks the buyer about a suggestion waiting for Studio, at
 * the version it has now (decideCatalogSuggestion; S02), so the buyer's cell may answer it. Its message
 * is for the buyer and Studio's admin; Studio's own note for the admin alone.
 */
async function adminAsksBuyer(context: CellContext, suggestionId: string, version: number): Promise<Sentinel[]> {
  const admin = await adminToken(context);
  const message = nameSentinel("Studio's request to a buyer, sent before a cell", OWNER_SUGGESTS);
  const own = nameSentinel("Studio's own note on a request to a buyer, sent before a cell", PROPOSAL_READERS);
  const answer = await context.inject({
    method: "POST",
    url: `/v1/studio/catalog-suggestions/${suggestionId}/decisions`,
    headers: { authorization: `Bearer ${admin.token}`, "idempotency-key": randomUUID(), "if-match": current(version) },
    payload: { outcome: "request_information", message: message.name, reason: own.name },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's request to a buyer answered ${answer.body}`);
  return [...admin.sentinels, message, own];
}

/**
 * Studio's decision on a buyer's suggestion (decideCatalogSuggestion; S02; cat §6.3), at the version it
 * has now, as `kind` names it: a resolution to the published family `entries.family`; a request for
 * information; a rejection; a rejection sent under a key the admin sent it under just before (a
 * replay); a rejection at a version the suggestion hasn't reached, without `If-Match` or without a key;
 * or a resolution to a family never published. A rejection's reason and a request's message are for
 * the buyer and Studio's admin; Studio's own note on a resolution or a request, for the admin alone.
 */
function suggestionDecision(
  which: keyof Suggestions,
  kind: "resolve" | "request" | "reject" | "replay" | "stale" | "unmatched" | "keyless" | "unpublished",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.suggestions[which];
    const { version } = await w.suggestionState(id);
    const own = kind === "resolve" || kind === "request" || kind === "unpublished";
    const reason = nameSentinel(`a suggestion's decision's note (${kind})`, own ? PROPOSAL_READERS : OWNER_SUGGESTS);
    const message = nameSentinel(`a suggestion's request to its buyer (${kind})`, OWNER_SUGGESTS);
    const body =
      kind === "resolve" || kind === "unpublished"
        ? {
            outcome: "resolve",
            entry_id: kind === "unpublished" ? w.entries.draft : w.entries.family,
            reason: reason.name,
          }
        : kind === "request"
          ? { outcome: "request_information", message: message.name, reason: reason.name }
          : { outcome: "reject", reason: reason.name };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const first = await inject({
        method: "POST",
        url: `/v1/studio/catalog-suggestions/${id}/decisions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the admin's rejection answered ${first.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [reason, message] };
  };
}

/**
 * The buyer's answer to Studio's request (answerCatalogSuggestion; B08; cat §6.3), at the version the
 * suggestion has now, with the product suggested again, as `kind` names it: fresh, under a key sent
 * just before with the same body (a replay), or with a messaging link in the message (FQ80), each for
 * the owning buyer after the admin asks again if an earlier cell's answer sent it back to Studio
 * (`adminAsksBuyer`); at a version the suggestion hasn't reached; without `If-Match` or a key; or as it
 * is, whatever its state (`as_is`). The message and the corrected name are for the buyer and Studio's admin.
 */
function suggestionAnswer(
  which: keyof Suggestions,
  kind: "fresh" | "replay" | "link" | "stale" | "unmatched" | "keyless" | "as_is",
) {
  return async (context: CellContext): Promise<Prepared> => {
    const { world, role, credentials, inject } = context;
    const w = planted(world);
    const id = w.suggestions[which];
    const sentinels: Sentinel[] = [];
    let now = await w.suggestionState(id);
    const answering = (kind === "fresh" || kind === "replay" || kind === "link") && role === "buyer.owner";
    if (answering && now.status === "submitted") {
      sentinels.push(...(await adminAsksBuyer(context, id, now.version)));
      now = await w.suggestionState(id);
    }
    const message = nameSentinel(`a buyer's answer to Studio (${kind})`, OWNER_SUGGESTS);
    const corrected = nameSentinel(`a product suggested again (${kind})`, OWNER_SUGGESTS);
    const link = phoneSentinel("a number in a messaging link in a buyer's answer to Studio");
    sentinels.push(message, corrected, link);
    const body = {
      message: kind === "link" ? `Écris-moi sur wa.me/${link.e164.slice(1)}` : message.name,
      suggested: { category_id: world.ids.category, product_name: corrected.name },
    };
    const version = now.version;
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && answering && credentials) {
      const first = await inject({
        method: "POST",
        url: `/v1/catalog/suggestions/${id}/answers`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first answer answered ${first.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels };
  };
}

/** A request of the world's (`Requests`), for the path. */
function intentAt(which: keyof Requests["intents"]) {
  return (world: World) => ({ intent_id: planted(world).requests.intents[which] });
}

/** Who a request of the world's is for: its buyer alone (T8). */
const buyerOf = (which: keyof Requests["intents"]): Role => (which === "other" ? "buyer.other" : "buyer.owner");

/** A cell whose answer is a lead, for the staff of the branch reading it (T9, T65). */
function ofLead(status: number): Cell {
  return { status, audience: "lead" };
}

/**
 * Where a lead is read (`Requests`): the requests place's branch, the rival's there (both admitted to
 * the world's open requests), or the world's first branch, which no request admits.
 */
type LeadBranch = "place" | "rival" | "first";
function leadBranch(w: ReturnType<typeof planted>, at: LeadBranch): string {
  return at === "place" ? w.requests.branch : at === "rival" ? w.requests.rival : w.shops.branch;
}

/** A lead's path: `at`'s branch and, but for the list, a request of the world's. */
function leadAt(at: LeadBranch, which?: keyof Requests["intents"]) {
  return (world: World) => {
    const w = planted(world);
    return { branch_id: leadBranch(w, at), ...(which === undefined ? {} : { intent_id: w.requests.intents[which] }) };
  };
}

/**
 * The cells of a lead operation (M05, M06; T7, T65; FQ35): at the requests place's branch or the
 * rival's, its sales clerk `allowed`; at the world's first branch, its owner, manager and sales clerk
 * `allowed`, and its cashier and finance FORBIDDEN, who may not answer requests; anyone else NOT_FOUND,
 * as for a missing branch.
 */
function leadCells(at: LeadBranch, allowed: Cell): Record<ActiveRole, Cell> {
  if (at === "place") return shopCells({ "seller.eligible_branch": allowed });
  if (at === "rival") return shopCells({ "seller.competing_branch": allowed });
  return shopCells({
    "staff.owner": allowed,
    "staff.manager": allowed,
    "seller.eligible_branch": allowed,
    "staff.finance": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
}

/**
 * The request naming the catalog seller roles' family (`Requests["catalog"]`), at `role`'s branch, or at
 * the requests place's, which the predicate admits.
 */
function roleRequestAt(role: CatalogSeller | "place") {
  return (world: World) => {
    const { requests } = planted(world);
    return { branch_id: role === "place" ? requests.branch : requests.sellers[role], intent_id: requests.catalog };
  };
}

/** The request to the shops of a category, in its buyer's words (`Requests["intents"]["words"]`), at `role`'s branch. */
const wordsAt = (role: CatalogSeller) => (world: World) => {
  const { requests } = planted(world);
  return { branch_id: requests.sellers[role], intent_id: requests.intents.words };
};

/**
 * A report of a request of the world's from `at`'s branch (reportIntent; spec §19), as `kind` names it:
 * a fresh one; the same key and body sent just before by the branch's sales clerk (a replay); the same
 * key with another note; or without a key. Its note is for Studio's moderation alone (slice 8): no
 * answer of the run and no log line carries it (T13). Each person's account first set to `taken` of its 20
 * reports in ten minutes (`intent_reports`, slice 8's part 4): none, so the row's states, each sent twice
 * with the T7 check's guessed id, meet the limit only in the last state, which plants it at 20.
 */
function leadReport(
  kind: "fresh" | "replay" | "mismatch" | "keyless",
  at: LeadBranch,
  which: keyof Requests["intents"],
  taken = 0,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    if (isPerson(role)) await w.readLimit(role, taken, "intent_reports");
    const note = nameSentinel(`what ${role} writes in a report (${kind})`, []);
    const sentinels: Sentinel[] = [note];
    const body = (text: string) => ({ reason: "contact_details", note: text });
    const { key, headers } = keyed(kind === "keyless");
    const clerk: ActiveRole = at === "rival" ? "seller.competing_branch" : "seller.eligible_branch";
    if ((kind === "replay" || kind === "mismatch") && credentials && role === clerk) {
      const first = kind === "replay" ? note : nameSentinel(`what ${role} first writes in a report under the key`, []);
      if (first !== note) sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: `/v1/branches/${leadBranch(w, at)}/leads/${w.requests.intents[which]}/reports`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body(first.name),
        as: { role, audience: "lead" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s first report answered ${answer.body}`);
    }
    return { body: body(note.name), headers, sentinels };
  };
}

/**
 * A shop's report that the world's request isn't for it (reportIntent's `not_relevant`; FQ102), with a note
 * when `noted`, which it doesn't take: the note is nobody's to read.
 */
function notRelevantReport(noted: boolean) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    if (isPerson(role)) await planted(world).readLimit(role, 0, "intent_reports");
    const note = nameSentinel(`what ${role} writes in a report that takes no note`, []);
    return {
      body: { reason: "not_relevant", ...(noted ? { note: note.name } : {}) },
      headers: keyed(false).headers,
      sentinels: noted ? [note] : [],
    };
  };
}

/**
 * A request's terms (B07; spec §4): the catalog's variant at its published version, new, one of it, in
 * Mes zones and the requests place's zone, which the predicate admits the place's branch for (T65).
 */
function requestTerms(world: World, extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const w = planted(world);
  return {
    product: { entry_id: w.catalog.variant, version: w.requests.version },
    requirements: [],
    condition: "new",
    quantity: 1,
    extra_zone_ids: [w.requests.zone],
    ...extra,
  };
}

/** In place of the product a request names: `wanted`, in the buyer's words, to the shops of the world's category (ADR-094). */
const inWords = (world: World, wanted: string) => ({
  product: undefined,
  wanted,
  category_id: world.ids.category,
});

/**
 * A search of what shops already list (searchListedProducts; B05; ADR-094): one of `what`, in the world's shared zone and
 * the requests place's, whatever its price unless `extra` says one.
 */
const listedSearch = (
  world: World,
  what: Readonly<Record<string, unknown>>,
  extra: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> => ({
  what,
  quantity: 1,
  zone_ids: [world.ids.zone, planted(world).requests.zone],
  ...extra,
});

/**
 * A publication by the cell's caller (createIntent; B07; spec §4), as `kind` names it: reaching the
 * requests place, with a fresh photo of the caller's own; the same key and body sent just before (a
 * replay), or the same key with another description; reaching only the world's shared zone, where no
 * branch is admitted (NO_ELIGIBLE_BRANCH); with an archived zone added; with a photo of an account
 * that isn't a role; without a key; or with every request it has open, more than ten for the owning buyer (`full`, FQ173),
 * when each other kind starts from none. Its budget, description and photo are the caller's alone (T8).
 */
function publication(
  kind:
    | "fresh"
    | "replay"
    | "mismatch"
    | "nobody"
    | "archived"
    | "foreign"
    | "keyless"
    | "guided"
    | "shopGuided"
    | "priceGuided"
    | "words"
    | "full",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const readers: Role[] = [role];
    const note = nameSentinel(`what ${role} writes in a request (${kind})`, readers);
    const budget = amountSentinel(`${role}'s budget for a request (${kind})`, readers);
    const sentinels: Sentinel[] = [note, budget];
    // A product the catalog doesn't know, in the caller's words: read by the shops of the category it's sent to (ADR-094).
    const wanted = nameSentinel(`what ${role} asks for in their own words`, [role, ...CATEGORY_READERS]);
    if (kind === "words") sentinels.push(wanted);
    let photos: string[] = [];
    if (kind === "foreign") photos = [w.requests.foreignPhoto];
    else if (isPerson(role)) {
      const photo = await w.freshRequestPhoto(role);
      sentinels.push({ label: `${role}'s request photo's id (${kind})`, forms: [photo], visibleTo: readers });
      photos = [photo];
    }
    const zones =
      kind === "nobody"
        ? { extra_zone_ids: [world.ids.zone] }
        : kind === "archived"
          ? { extra_zone_ids: [w.requests.zone, w.shops.archived] }
          : {};
    const body = (description: string) => ({
      ...requestTerms(world, zones),
      ...(kind === "words" ? inWords(world, wanted.name) : {}),
      max_total_xof: budget.amount,
      description,
      accepts_alternatives: false,
      warranty: "preferred",
      ...(photos.length === 0 ? {} : { photo_upload_ids: photos }),
      ...(kind === "guided" ? { guidance_id: w.guidance.publishing } : {}),
      ...(kind === "shopGuided" ? { guidance_id: w.shopGuidance.read } : {}),
      ...(kind === "priceGuided" ? { guidance_id: w.priceGuidance.read } : {}),
    });
    if (kind === "full") await w.reopened();
    else if (isPerson(role)) await w.roomToOpen(role);
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && isPerson(role)) {
      const first =
        kind === "replay" ? note : nameSentinel(`what ${role} first writes in a request under the key`, readers);
      if (first !== note) sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: "/v1/intents",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body(first.name),
        as: { role, audience: "self" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s first request answered ${answer.body}`);
    }
    return { body: body(note.name), headers, sentinels };
  };
}

/**
 * An edit of a request of the world's (updateIntent; B08; spec §4, §28), at the version it has now, as
 * `kind` names it: its budget, description and photos (a fresh one of the caller's own), which make no
 * revision; its quantity, which makes one (T26); at a version it hasn't reached; or without `If-Match`.
 * The new budget and description are its buyer's alone (T8).
 */
function intentEdit(
  which: keyof Requests["intents"],
  kind: "immaterial" | "material" | "stale" | "unmatched" | "foreign" | "taken",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    // An edit its buyer makes, of a request still open when the leads' rows run: its branches' sales
    // clerks read the new description and photo there, never its budget (T8, T65). Any other edit is
    // refused, and its values are its buyer's alone.
    const applied = (kind === "immaterial" || kind === "material") && role === buyerOf(which);
    const open = applied && OPEN_FOR_LEADS.includes(which);
    const readers: Role[] = open ? [buyerOf(which), ...LEAD_READERS] : [buyerOf(which)];
    const { version } = await w.intentState(w.requests.intents[which]);
    const note = nameSentinel(`a request's new description (${which}, ${kind})`, readers);
    const budget = amountSentinel(`a request's new budget (${which}, ${kind})`, [buyerOf(which)]);
    const sentinels: Sentinel[] = [note, budget];
    let body: Record<string, unknown> = { max_total_xof: budget.amount, description: note.name };
    if (kind === "material") body = { quantity: 2, description: note.name };
    else if (kind === "foreign") body = { ...body, photo_upload_ids: [w.requests.foreignPhoto] };
    else if (kind === "taken") body = { ...body, photo_upload_ids: [w.requests.photo] };
    else if (isPerson(role)) {
      const photo = await w.freshRequestPhoto(role);
      // Attached only when the caller is the request's buyer.
      const visibleTo: Role[] = open ? [role, ...LEAD_READERS] : [role];
      sentinels.push({ label: `${role}'s photo for a request (${which})`, forms: [photo], visibleTo });
      body = { ...body, photo_upload_ids: [photo] };
    }
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return { body, headers: ifMatch, sentinels };
  };
}

/**
 * A renewal or a close of a request of the world's (renewIntent, closeIntent; B08; spec §4), at the
 * version it has now, as `kind` names it: fresh; under a key its buyer sent just before (a replay, the
 * buyer's own cell alone); at a version it hasn't reached; without `If-Match`; or without a key.
 */
function intentCommand(
  path: "renewal" | "closure",
  which: keyof Requests["intents"],
  kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.requests.intents[which];
    const { version } = await w.intentState(id);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === buyerOf(which)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intents/${id}/${path}`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first ${path} answered ${first.body}`);
    }
    return { headers: { ...headers, ...ifMatch } };
  };
}

/**
 * What was on a buyer's page of a request of the world's, marked (markIntentSeen; B08): on `read`, every
 * offer and message planted there, the offer above its budget and another request's named too (that neither is
 * marked is `tests/src/requests/news.test.ts`'s); as `kind` names it: fresh; under a key its buyer sent just before (a
 * replay, the buyer's own cell alone); or without a key.
 */
function seenMark(which: keyof Requests["intents"], kind: "fresh" | "replay" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { requests } = planted(world);
    const body = {
      offers: [requests.offers.within, requests.offers.above, requests.offers.rivals].map((offer) => ({
        offer_id: offer,
        version: 1,
      })),
      message_id: requests.messages.answered,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === buyerOf(which)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intents/${requests.intents[which]}/seen`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first mark answered ${first.body}`);
    }
    return { body, headers };
  };
}

/** A guidance session of the world's (`Guidance`). */
type SessionOf = keyof Guidance;

/** The buyer each guidance session of the world's belongs to. */
const sessionBuyer = (which: SessionOf): Role =>
  ["other", "otherAnswering", "otherDiscarding", "publishing", "otherMessaging"].includes(which)
    ? "buyer.other"
    : "buyer.owner";

/** A guidance session of the world's, for the path. */
function sessionAt(which: SessionOf) {
  return (world: World) => ({ guidance_id: planted(world).guidance[which] });
}

/**
 * A new session (createIntentGuidance; B05), as `kind` names it: nothing chosen, from the catalog's
 * variant, with an archived zone added, or without a key.
 */
function sessionStart(kind: "fresh" | "product" | "archived" | "keyless") {
  return ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const body =
      kind === "product"
        ? { product: { entry_id: w.catalog.variant, version: w.requests.version } }
        : kind === "archived"
          ? { extra_zone_ids: [w.shops.archived] }
          : {};
    return Promise.resolve({ body, headers: keyed(kind === "keyless").headers });
  };
}

/**
 * A tap on a guidance session of the world's (answerIntentGuidance; B05), at the version it has now, as
 * `kind` names it: a new budget, the caller's own sentinel, for the session's buyer alone (T8); under a key
 * its buyer sent just before (a replay, the buyer's own cell alone); at a version it hasn't reached; without
 * `If-Match`; or without a key.
 */
function sessionTap(which: SessionOf, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.guidance[which];
    const version = await w.guidanceVersion(id);
    const budget = amountSentinel(`${role}'s budget tapped in a guidance session (${which}, ${kind})`, [
      sessionBuyer(which),
    ]);
    const body = { kind: "max_total_xof", max_total_xof: budget.amount };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === sessionBuyer(which)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intent-guidance/${id}/answers`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first tap answered ${first.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [budget] };
  };
}

/**
 * The buyer's words on a guidance session of the world's (sendIntentGuidanceMessage; B05; part 4), at the
 * version it has now, as `kind` names it, holding a number that is the caller's own sentinel: taken out
 * before the model reads the words, and in no answer or log (T68); under a key its buyer sent just before
 * (a replay, the buyer's own cell alone); at a version it hasn't reached; without `If-Match`; or without
 * a key.
 */
function sessionWords(which: SessionOf, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.guidance[which];
    const version = await w.guidanceVersion(id);
    const phone = phoneSentinel(`the number in ${role}'s words to a guidance session (${which}, ${kind})`);
    const body = { text: `Un téléviseur 43 pouces, appelle-moi au ${phone.e164}` };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === sessionBuyer(which)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intent-guidance/${id}/messages`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first message answered ${first.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [phone] };
  };
}

/** The consent given for `version` (recordVoiceConsent; B05 / Consentement), or without a key. */
function consentGiven(version: number, keyless = false) {
  return (): Promise<Prepared> =>
    Promise.resolve({ body: { disclosure_version: version }, headers: keyed(keyless).headers });
}

/** A recording of the world's (`Voice`), in the guidance session `session` names, for the path. */
function recordingAt(session: SessionOf, which: keyof Voice) {
  return (world: World) => ({
    guidance_id: planted(world).guidance[session],
    recording_id: planted(world).voice[which],
  });
}

/**
 * A recording's signed URL asked for in a guidance session of the world's (createIntentGuidanceRecording;
 * B05 / Enregistrement), as `kind` names it: three seconds, under a key its buyer sent just before (a
 * replay, the buyer's own cell alone), longer than 30 seconds, or without a key.
 */
function recordingAsk(which: SessionOf, kind: "fresh" | "replay" | "long" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const body = { content_type: "audio/mp4", byte_size: 4096, duration_ms: kind === "long" ? 30_001 : 3000 };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === sessionBuyer(which)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intent-guidance/${planted(world).guidance[which]}/recordings`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first recording answered ${first.body}`);
    }
    return { body, headers };
  };
}

/**
 * A transcription of a recording of the world's (transcribeIntentGuidanceRecording; B05 / Transcription),
 * fresh, under a key its buyer sent just before (a replay, the buyer's own cell alone), or without a key.
 */
function transcription(session: SessionOf, which: keyof Voice, kind: "fresh" | "replay" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === sessionBuyer(session)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intent-guidance/${w.guidance[session]}/recordings/${w.voice[which]}/transcription`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: {},
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first transcription answered ${first.body}`);
    }
    return { body: {}, headers };
  };
}

/** A discard of a guidance session of the world's (discardIntentGuidance), fresh or under a key its buyer sent just before. */
function sessionDiscard(which: SessionOf, kind: "fresh" | "replay") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const id = planted(world).guidance[which];
    const { key, headers } = keyed(false);
    if (kind === "replay" && credentials && role === sessionBuyer(which)) {
      const first = await inject({
        method: "POST",
        url: `/v1/intent-guidance/${id}/discard`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: {},
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first discard answered ${first.body}`);
    }
    return { body: {}, headers };
  };
}

/** A search in Le Prix du Jour of the world's (`PriceGuidance`; B10; Stage 3). */
type SearchOf = keyof PriceGuidance;

const searchBuyer = (which: SearchOf): Role => (which.startsWith("other") ? "buyer.other" : "buyer.owner");

/** A search of the world's, for the path. */
function searchAt(which: SearchOf) {
  return (world: World) => ({ guidance_id: planted(world).priceGuidance[which] });
}

/** Paths that are no buyer's search: Trouve-moi ça's session and a shop's, their makers' too (T66), and a guessed one. */
const notSearches: readonly { readonly name: string; readonly id: (world: World) => string }[] = [
  { name: "a Trouve-moi ça session, its buyer's too (T66)", id: (world) => planted(world).guidance.read },
  { name: "a shop's Mes produits session, its maker's too (T66)", id: (world) => planted(world).shopGuidance.read },
  { name: "an unknown session", id: () => unknownId("aig") },
];

/** A new search (createDailyPriceGuidance; B10): in the zones of the planted prices, with an archived one, or no key. */
function searchStart(kind: "fresh" | "archived" | "keyless") {
  return ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const zones = [w.requests.zone, kind === "archived" ? w.shops.archived : world.ids.zone];
    return Promise.resolve({ body: { zone_ids: zones }, headers: keyed(kind === "keyless").headers });
  };
}

type SearchKind = "fresh" | "replay" | "stale" | "unmatched" | "keyless";

/**
 * A command on a search of the world's, at `rest` under its path, as `kind` names it: fresh; under a key its buyer sent
 * just before (a replay, the buyer's own cell alone); at a version it hasn't reached; without `If-Match`; or without a
 * key. `versioned` says whether the command takes one.
 */
async function searchCommand(
  { world, role, credentials, inject }: CellContext,
  which: SearchOf,
  rest: string,
  body: Readonly<Record<string, unknown>>,
  kind: SearchKind,
  versioned: boolean,
): Promise<Prepared> {
  const w = planted(world);
  const id = w.priceGuidance[which];
  const version = await w.guidanceVersion(id);
  const { key, headers } = keyed(kind === "keyless");
  const matched: Record<string, string> =
    !versioned || kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
  if (kind === "replay" && credentials && role === searchBuyer(which)) {
    const first = await inject({
      method: "POST",
      url: `/v1/daily-price-guidance/${id}/${rest}`,
      headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...matched },
      payload: body,
      as: { role, audience: "self" },
    });
    if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first ${rest} answered ${first.body}`);
  }
  return { body, headers: { ...headers, ...matched } };
}

/** A tap on a search of the world's (answerDailyPriceGuidance; B10): what waits confirmed, which changes no filter here. */
const searchTap = (which: SearchOf, kind: SearchKind) => (context: CellContext) =>
  searchCommand(context, which, "answers", { kind: "confirm" }, kind, true);

/**
 * The buyer's words on a search of the world's (sendDailyPriceGuidanceMessage; B10): the priced pack's word, and a number
 * that is the caller's own sentinel, taken out before the model reads them, and in no answer or log (T68).
 */
const searchWords = (which: SearchOf, kind: SearchKind) => async (context: CellContext) => {
  const phone = phoneSentinel(`the number in ${context.role}'s words to a Prix du Jour search (${which}, ${kind})`);
  const text = `${planted(context.world).dailyPacks.countedWord}, appelle-moi au ${phone.e164}`;
  return { ...(await searchCommand(context, which, "messages", { text }, kind, true)), sentinels: [phone] };
};

/** A name written on a search of the world's with the caller's own number in it: refused, so it's never kept or sent (T68). */
const searchNamed = (which: SearchOf) => async (context: CellContext) => {
  const phone = phoneSentinel(`the number in the name ${context.role} writes on a Prix du Jour search`);
  const name = `${planted(context.world).dailyPacks.countedWord} ${phone.e164}`;
  return {
    ...(await searchCommand(context, which, "answers", { kind: "name", name }, "fresh", true)),
    sentinels: [phone],
  };
};

/** A discard of a search of the world's (discardDailyPriceGuidance). */
const searchDiscard = (which: SearchOf, kind: SearchKind) => (context: CellContext) =>
  searchCommand(context, which, "discard", {}, kind, false);

/** A recording's signed URL asked for in a search of the world's (createDailyPriceGuidanceRecording): three seconds, or longer than 30. */
const searchRecording =
  (which: SearchOf, kind: SearchKind, durationMs = 3000) =>
  (context: CellContext) =>
    searchCommand(
      context,
      which,
      "recordings",
      { content_type: "audio/mp4", byte_size: 4096, duration_ms: durationMs },
      kind,
      false,
    );

/** A recording of the world's in a search of its buyer's, for the path. */
function searchRecordingAt(session: SearchOf, which: keyof PriceVoice) {
  return (world: World) => ({
    guidance_id: planted(world).priceGuidance[session],
    recording_id: planted(world).priceVoice[which],
  });
}

/** Its transcription (transcribeDailyPriceGuidanceRecording). */
const searchTranscription = (session: SearchOf, which: keyof PriceVoice, kind: SearchKind) => (context: CellContext) =>
  searchCommand(
    context,
    session,
    `recordings/${planted(context.world).priceVoice[which]}/transcription`,
    {},
    kind,
    false,
  );

/** A Mes produits search session of the world's (`ShopGuidance`; Stage 2A slice 5). */
type ShopSessionOf = keyof ShopGuidance;

/** Whether the session is the competitor's sales clerk's, at its own branch, or the first branch's clerk's. */
const isCompetitors = (which: ShopSessionOf): boolean => which.startsWith("competitor");

/** The staff member who made the session: the only one who may use it (T7, T66). */
const shopMaker = (which: ShopSessionOf): ActiveRole =>
  isCompetitors(which) ? "seller.competing_branch" : "seller.eligible_branch";

/** The branch of the session, for its path. */
const shopBranch = (w: ReturnType<typeof planted>, which: ShopSessionOf): string =>
  isCompetitors(which) ? w.shops.competitorBranch : w.shops.branch;

/** A Mes produits session of the world's at its own branch, for the path. */
function shopSessionAt(which: ShopSessionOf) {
  return (world: World) => {
    const w = planted(world);
    return { branch_id: shopBranch(w, which), guidance_id: w.shopGuidance[which] };
  };
}

/**
 * The cells of an operation on a Mes produits session of the world's (M07; T7, T20, T66): its maker
 * `allowed`; at the first branch, its cashier and finance, who hold no catalog task (decide.ts
 * `guidance.branch`), FORBIDDEN; anyone else NOT_FOUND, as for a missing session, the branch's owner and
 * manager too, who hold the task but didn't make the session; the guest and Studio's sessions
 * UNAUTHENTICATED.
 */
function shopSessionCells(which: ShopSessionOf, allowed: Cell): Record<ActiveRole, Cell> {
  if (isCompetitors(which)) return shopCells({ "seller.competing_branch": allowed });
  return shopCells({
    "seller.eligible_branch": allowed,
    "staff.finance": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
}

/**
 * A first request, under the cell's own key, sent by the session's maker just before the cell's (whose is
 * then a replay): nothing for anyone else, whose cell is refused before the key is read.
 */
async function sentFirst(
  context: CellContext,
  maker: ActiveRole,
  branchId: string,
  rest: string,
  key: string,
  extra: Record<string, string>,
  payload: Readonly<Record<string, unknown>>,
  audience: ScannerAudience,
  route = "product-guidance",
): Promise<void> {
  const { role, credentials, inject } = context;
  if (role !== maker || !credentials) return;
  const first = await inject({
    method: "POST",
    url: `/v1/branches/${branchId}/${route}${rest}`,
    headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...extra },
    payload,
    as: { role, audience },
  });
  if (first.statusCode !== 201) throw new Error(`privacy: the shop's first request to ${rest} answered ${first.body}`);
}

/**
 * A new Mes produits session at the first branch (createProductSelectionGuidance; M07), as `kind` names it:
 * nothing chosen, within an offered category of the world's (`categories.leaf`), the same key and body the
 * cell's caller sent just before (a replay), or without a key.
 */
function shopStart(kind: "fresh" | "category" | "replay" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const body = kind === "category" ? { category_id: w.categories.leaf } : {};
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && FIRST_PROPOSERS.includes(context.role)) {
      await sentFirst(context, context.role, w.shops.branch, "", key, {}, body, "branch");
    }
    return { body, headers };
  };
}

/**
 * A tap on a Mes produits session of the world's (answerProductSelectionGuidance; M07), at the version it has
 * now, as `kind` names it: the new condition; under a key its maker sent just before (a replay, its maker's
 * cell alone); at a version it hasn't reached; without `If-Match`; or without a key.
 */
function shopTap(which: ShopSessionOf, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const version = await w.guidanceVersion(w.shopGuidance[which]);
    const body = { kind: "condition", condition: "new" };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const rest = `/${w.shopGuidance[which]}/answers`;
      await sentFirst(context, shopMaker(which), shopBranch(w, which), rest, key, ifMatch, body, "branch");
    }
    return { body, headers: { ...headers, ...ifMatch } };
  };
}

/**
 * The shop's words on a Mes produits session of the world's (sendProductSelectionGuidanceMessage; M07), at the
 * version it has now, as `kind` names it, holding a number that is the caller's own sentinel: taken out
 * before the model reads the words, and in no answer or log (T68); under a key its maker sent just before (a
 * replay, its maker's cell alone); at a version it hasn't reached; without `If-Match`; or without a key.
 */
function shopWords(which: ShopSessionOf, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const version = await w.guidanceVersion(w.shopGuidance[which]);
    const phone = phoneSentinel(`the number in ${context.role}'s words to a Mes produits session (${which}, ${kind})`);
    const body = { text: `Un téléviseur 43 pouces neuf, appelez-nous au ${phone.e164}` };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const rest = `/${w.shopGuidance[which]}/messages`;
      await sentFirst(context, shopMaker(which), shopBranch(w, which), rest, key, ifMatch, body, "branch");
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [phone] };
  };
}

/** A discard of a Mes produits session of the world's (discardProductSelectionGuidance), fresh or a replay. */
function shopDiscard(which: ShopSessionOf, kind: "fresh" | "replay") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const { key, headers } = keyed(false);
    if (kind === "replay") {
      const rest = `/${w.shopGuidance[which]}/discard`;
      await sentFirst(context, shopMaker(which), shopBranch(w, which), rest, key, {}, {}, "branch");
    }
    return { body: {}, headers };
  };
}

/** A recording of a Mes produits session of the world's (`ShopVoice`), in the session `session` names. */
function shopRecordingAt(session: ShopSessionOf, which: keyof ShopVoice) {
  return (world: World) => {
    const w = planted(world);
    return {
      branch_id: shopBranch(w, session),
      guidance_id: w.shopGuidance[session],
      recording_id: w.shopVoice[which],
    };
  };
}

/**
 * A recording's signed URL asked for in a Mes produits session of the world's
 * (createProductSelectionRecording; M07 / Enregistrement), as `kind` names it: three seconds, under a key
 * its maker sent just before (a replay, its maker's cell alone), longer than 30 seconds, or without a key.
 */
function shopRecordingAsk(which: ShopSessionOf, kind: "fresh" | "replay" | "long" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const body = { content_type: "audio/mp4", byte_size: 4096, duration_ms: kind === "long" ? 30_001 : 3000 };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const rest = `/${w.shopGuidance[which]}/recordings`;
      await sentFirst(context, shopMaker(which), shopBranch(w, which), rest, key, {}, body, "self");
    }
    return { body, headers };
  };
}

/**
 * A transcription of a recording of a Mes produits session of the world's (transcribeProductSelectionRecording;
 * M07 / Transcription), fresh, under a key its maker sent just before (a replay, its maker's cell alone), or
 * without a key.
 */
function shopTranscription(session: ShopSessionOf, which: keyof ShopVoice, kind: "fresh" | "replay" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const rest = `/${w.shopGuidance[session]}/recordings/${w.shopVoice[which]}/transcription`;
      await sentFirst(context, shopMaker(session), shopBranch(w, session), rest, key, {}, {}, "self");
    }
    return { body: {}, headers };
  };
}

/** A private offer's guidance session of the world's (`OfferSessions`; Stage 2A slice 5, part 2). */
type OfferSessionOf = keyof OfferSessions;

/** The shop whose sales clerk made the session, at its branch: the only one who may use it (T7, T10). */
const offerSessionShop = (which: OfferSessionOf): OfferShop =>
  which.startsWith("competitor")
    ? "rival"
    : which.startsWith("ended")
      ? "seller.offer_holder_lost_eligibility"
      : "place";

/** A private offer's guidance session of the world's at its own branch, for the path. */
function offerSessionAt(which: OfferSessionOf) {
  return (world: World) => {
    const w = planted(world);
    return { branch_id: w.requests.offerShops[offerSessionShop(which)].branch, guidance_id: w.offerSessions[which] };
  };
}

/**
 * The cells of an operation on a private offer's guidance session of the world's (M06; T7, T10, T20, T66):
 * its maker `allowed`; anyone else NOT_FOUND, as for a missing session, the branches' other staff and the
 * other shops' clerks reading the same lead too; the guest and Studio's sessions UNAUTHENTICATED. No
 * branch of the world's whose cashier or finance is a role reads a lead (`leadCells`).
 */
function offerSessionCells(which: OfferSessionOf, allowed: Cell): Record<ActiveRole, Cell> {
  return shopCells({ [CLERK_OF[offerSessionShop(which)]]: allowed });
}

/** The branch of an offer's shop of the world's, or the world's first branch, which no request admits. */
const offerBranch = (w: ReturnType<typeof planted>, at: OfferShop | "first"): string =>
  at === "first" ? w.shops.branch : w.requests.offerShops[at].branch;

/** A lead of the world's at `at`'s branch, for the path of a new session. */
function offerLeadAt(at: OfferShop | "first", which: keyof Requests["intents"]) {
  return (world: World) => {
    const w = planted(world);
    return { branch_id: offerBranch(w, at), intent_id: w.requests.intents[which] };
  };
}

/**
 * A new private offer's session on a lead of the world's (createOfferGuidance; M06), at `at`'s branch, as
 * `kind` names it: fresh, the same key the branch's clerk sent just before (a replay), or without a key.
 * The caller's sessions in the window first set to none, so the rows of every mode never meet the limit
 * (FQ100).
 */
function offerStart(kind: "fresh" | "replay" | "keyless", at: OfferShop | "first", which: keyof Requests["intents"]) {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    if (isPerson(context.role)) await w.readLimit(context.role, 0, "guidance_sessions");
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && at !== "first") {
      const route = `leads/${w.requests.intents[which]}/offer-guidance`;
      await sentFirst(context, CLERK_OF[at], offerBranch(w, at), "", key, {}, {}, "branch", route);
    }
    return { body: {}, headers };
  };
}

/**
 * A tap on a private offer's guidance session of the world's (answerOfferGuidance; M06), at the version it
 * has now, as `kind` names it: a warranty; under a key its maker sent just before (a replay, its maker's
 * cell alone); at a version it hasn't reached; without `If-Match`; or without a key.
 */
function offerTap(which: OfferSessionOf, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const version = await w.guidanceVersion(w.offerSessions[which]);
    const body = { warranty_months: 6 };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const shop = offerSessionShop(which);
      const rest = `/${w.offerSessions[which]}/answers`;
      const branch = w.requests.offerShops[shop].branch;
      await sentFirst(context, CLERK_OF[shop], branch, rest, key, ifMatch, body, "branch", "offer-guidance");
    }
    return { body, headers: { ...headers, ...ifMatch } };
  };
}

/**
 * The shop's words on a private offer's guidance session of the world's (sendOfferGuidanceMessage; M06), at
 * the version it has now, as `kind` names it, holding a number that is the caller's own sentinel: taken out
 * before the model reads the words, and in no answer or log (T68); under a key its maker sent just before
 * (a replay, its maker's cell alone); at a version it hasn't reached; without `If-Match`; or without a key.
 */
function offerWords(which: OfferSessionOf, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const version = await w.guidanceVersion(w.offerSessions[which]);
    const phone = phoneSentinel(`the number in ${context.role}'s words to an offer's session (${which}, ${kind})`);
    const body = { text: `Garantie 6 mois, appelez-nous au ${phone.e164}` };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const shop = offerSessionShop(which);
      const rest = `/${w.offerSessions[which]}/messages`;
      const branch = w.requests.offerShops[shop].branch;
      await sentFirst(context, CLERK_OF[shop], branch, rest, key, ifMatch, body, "branch", "offer-guidance");
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [phone] };
  };
}

/**
 * The states every write on an offer's session meets beside its own (T7, T66): the place's clerk's session
 * on a request closed, which the place never offered on (as a missing session, to its maker too); the
 * rival's session at the place's branch; and a Mes produits session of the first branch's, on this route.
 */
function offerElsewhere(request: (which: OfferSessionOf) => NonNullable<State["request"]>): State[] {
  return [
    {
      name: "its session on a request closed, the branch never having offered",
      database: "answers",
      params: offerSessionAt("unread"),
      request: request("unread"),
      cells: shopCells({}),
    },
    {
      name: "the rival's session at the place's branch",
      database: "answers",
      params: (world) => ({
        branch_id: planted(world).requests.branch,
        guidance_id: planted(world).offerSessions.competitor,
      }),
      request: request("competitor"),
      cells: shopCells({}),
    },
    {
      name: "a Mes produits session at the first branch, on this route",
      database: "answers",
      params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: planted(world).shopGuidance.read }),
      request: request("read"),
      cells: shopSessionCells("read", NOT_FOUND_PRO),
    },
  ];
}

/** A discard of a private offer's guidance session of the world's (discardOfferGuidance), fresh or a replay. */
function offerDiscard(which: OfferSessionOf, kind: "fresh" | "replay") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const { key, headers } = keyed(false);
    if (kind === "replay") {
      const shop = offerSessionShop(which);
      const rest = `/${w.offerSessions[which]}/discard`;
      const branch = w.requests.offerShops[shop].branch;
      await sentFirst(context, CLERK_OF[shop], branch, rest, key, {}, {}, "branch", "offer-guidance");
    }
    return { body: {}, headers };
  };
}

/** A session on a plan's terms of the world's (`PlanSessions`; Stage 6; M13), at its own branch, for the path. */
const planSessionAt = (which: keyof PlanSessions) => (world: World) => ({
  branch_id: planted(world).shops.branch,
  guidance_id: planted(world).planSessions[which],
});

/**
 * The cells of an operation on a session on a plan's terms at the first branch (T7, T20, T66): its maker, the manager
 * or the owner, `allowed`; the other of the two, who publishes too, NOT_FOUND, as for a missing one; the branch's
 * staff without the task FORBIDDEN; anyone else NOT_FOUND.
 */
const planSessionCells = (maker: "staff.manager" | "staff.owner" | null, allowed: Cell): Record<ActiveRole, Cell> => ({
  ...managerCells(NOT_FOUND_PRO),
  ...(maker === null ? {} : { [maker]: allowed }),
});

/** A new session on a plan's terms at the first branch: fresh, the same key sent just before, or without a key. */
function planStart(kind: "fresh" | "replay" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    if (isPerson(context.role)) await w.readLimit(context.role, 0, "guidance_sessions");
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && (context.role === "staff.owner" || context.role === "staff.manager")) {
      await sentFirst(context, context.role, w.shops.branch, "", key, {}, {}, "branch", "campaign-guidance");
    }
    return { body: {}, headers };
  };
}

/**
 * The shop's words on a session on a plan's terms (sendCampaignGuidanceMessage; M13), at the version it has now, as
 * `kind` names it, holding a number that is the caller's own sentinel: taken out before the model reads the words, and
 * in no answer or log (T68).
 */
function planWords(which: keyof PlanSessions, kind: "fresh" | "replay" | "stale" | "unmatched" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const version = await w.guidanceVersion(w.planSessions[which]);
    const phone = phoneSentinel(`the number in ${context.role}'s words on a plan's terms (${which}, ${kind})`);
    const body = { text: `30 pièces, garantie 6 mois, appelez-nous au ${phone.e164}` };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay") {
      const rest = `/${w.planSessions[which]}/messages`;
      const [branch, route] = [w.shops.branch, "campaign-guidance"];
      await sentFirst(context, "staff.manager", branch, rest, key, ifMatch, body, "branch", route);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [phone] };
  };
}

/** A discard of a session on a plan's terms (discardCampaignGuidance), fresh or a replay. */
function planDiscard(which: keyof PlanSessions, kind: "fresh" | "replay") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const { key, headers } = keyed(false);
    if (kind === "replay") {
      const rest = `/${w.planSessions[which]}/discard`;
      const [branch, route] = [w.shops.branch, "campaign-guidance"];
      await sentFirst(context, "staff.manager", branch, rest, key, {}, {}, "branch", route);
    }
    return { body: {}, headers };
  };
}

/** The sessions no one at the first branch may use on this route: another shop's, another mode's, and none. */
const planElsewhere = (request?: (which: keyof PlanSessions) => NonNullable<State["request"]>): State[] => [
  ...(
    [
      ["the competitor's owner's session, at the first branch", (w) => w.planSessions.competitor],
      ["a Mes produits session at the first branch, on this route", (w) => w.shopGuidance.read],
      ["an unknown session", () => unknownId("aig")],
    ] as readonly (readonly [string, (w: ReturnType<typeof planted>) => string])[]
  ).map(([name, id]): State => ({
    name,
    database: "answers",
    params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: id(planted(world)) }),
    ...(request === undefined ? {} : { request: request("read") }),
    cells: planSessionCells(null, NOT_FOUND_PRO),
  })),
];

/** An offer of the world's (`Requests["offers"]`). */
type OfferOf = keyof Requests["offers"];

/** The shop each offer of the world's comes from, and the request it answers. */
const OFFER_OF: Readonly<Record<OfferOf, { readonly shop: OfferShop; readonly intent: keyof Requests["intents"] }>> = {
  within: { shop: "place", intent: "read" },
  above: { shop: "rival", intent: "read" },
  rivals: { shop: "rival", intent: "other" },
  reconfirm: { shop: "place", intent: "reconfirm" },
  expired: { shop: "place", intent: "outdated" },
  withdrawn: { shop: "place", intent: "withdrawn" },
  declined: { shop: "place", intent: "declined" },
  ended: { shop: "seller.offer_holder_lost_eligibility", intent: "revised" },
  flagged: { shop: "place", intent: "flagged" },
  removed: { shop: "place", intent: "removed" },
};

/** The sales clerk, a role, who answers requests at each shop of `Requests["offerShops"]`. */
const CLERK_OF: Readonly<Record<OfferShop, PersonRole>> = {
  place: "seller.eligible_branch",
  rival: "seller.competing_branch",
  "seller.stock_unknown": "seller.stock_unknown",
  "seller.offer_holder_lost_eligibility": "seller.offer_holder_lost_eligibility",
};

/**
 * The cells of an offer operation at `shop`'s branch (M06, M10; T7, T10, T20): its sales clerk `allowed`;
 * anyone else NOT_FOUND, as for a missing branch or offer; the guest and Studio's sessions UNAUTHENTICATED.
 */
function offerCells(shop: OfferShop, allowed: Cell): Record<ActiveRole, Cell> {
  return shopCells({ [CLERK_OF[shop]]: allowed });
}

/** An offer of the world's at the branch that sent it, or at `at`'s, for the path. */
function branchOfferAt(which: OfferOf, at: OfferShop = OFFER_OF[which].shop) {
  return (world: World) => {
    const { requests } = planted(world);
    return { branch_id: requests.offerShops[at].branch, offer_id: requests.offers[which] };
  };
}

/** An offer of the world's, for the buyer's path. */
function offerAt(which: OfferOf) {
  return (world: World) => ({ offer_id: planted(world).requests.offers[which] });
}

/**
 * An offer's terms (spec §5; M06): answering a request of the world's at its current revision, or the one
 * before (`older`), for the quantity it asks, valid to its expiry, with a twelve-month warranty, at `price`,
 * with `note` and `photos`.
 */
async function offerTerms(
  world: World,
  which: keyof Requests["intents"],
  price: number,
  note: string,
  options: { readonly older?: boolean; readonly photos?: readonly string[] } = {},
): Promise<Record<string, unknown>> {
  const w = planted(world);
  const request = await w.intentState(w.requests.intents[which]);
  return {
    intent_revision: options.older ? request.revision - 1 : request.revision,
    quantity: request.quantity,
    unit_price_xof: price,
    fees: [],
    valid_until: request.expiresAt,
    warranty_months: 12,
    note,
    ...(options.photos === undefined ? {} : { photo_upload_ids: options.photos }),
  };
}

/**
 * An offer the cell's caller sends (createOffer; M06; spec §5) on a request of the world's, from `shop`'s
 * registration at its branch, as `kind` names it: fresh, with a photo of the actual item when the caller is
 * the shop's sales clerk; the same key and body that clerk sent just before (a replay); the same key with
 * another note; at the revision before the request's current one; or without a key. Its price, note and
 * photo for the shop's clerk and the request's buyer once sent (T8, T71), and no one's if refused.
 */
function offerRequest(
  which: keyof Requests["intents"],
  shop: OfferShop,
  kind: "fresh" | "replay" | "mismatch" | "older" | "keyless" = "fresh",
  registration?: (w: ReturnType<typeof planted>) => string,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const at = w.requests.offerShops[shop];
    const clerk = role === CLERK_OF[shop];
    const readers: Role[] = clerk ? [role, buyerOf(which)] : [];
    const price = priceSentinel(`${role}'s price for an offer (${which}, ${kind})`, readers);
    const note = nameSentinel(`${role}'s note on an offer (${which}, ${kind})`, readers);
    const sentinels: Sentinel[] = [price, note];
    let photos: string[] | undefined;
    if (kind === "fresh" && clerk) {
      const photo = await w.freshOfferPhoto(shop);
      sentinels.push({ label: `${role}'s photo for an offer (${which})`, forms: [photo], visibleTo: readers });
      photos = [photo];
    }
    const body = async (text: string) => ({
      branch_id: at.branch,
      registration_id: registration ? registration(w) : at.registration,
      ...(await offerTerms(world, which, price.amount, text, {
        older: kind === "older",
        ...(photos === undefined ? {} : { photos }),
      })),
    });
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && clerk) {
      const first =
        kind === "replay" ? note : nameSentinel(`what ${role} first notes on an offer under the key`, readers);
      if (first !== note) sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: `/v1/intents/${w.requests.intents[which]}/offers`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: await body(first.name),
        as: { role, audience: "lead" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s first offer answered ${answer.body}`);
    }
    return { body: await body(note.name), headers, sentinels };
  };
}

/**
 * A revision of an offer of the world's (reviseOffer; M06; spec §5; T26, T27) at `at`'s branch, restating
 * its terms against its request's current revision, as `kind` names it: at the version it has now; at a
 * version it hasn't reached; without `If-Match`; or without a key. Its new price and note for the offer's
 * clerk and its buyer (the clerk alone above the budget) once made, and no one's if refused.
 */
function offerRevision(
  which: OfferOf,
  kind: "current" | "stale" | "unmatched" | "keyless",
  options: { readonly at?: OfferShop; readonly above?: boolean } = {},
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const { shop, intent } = OFFER_OF[which];
    const sent = kind === "current" && role === CLERK_OF[shop] && (options.at ?? shop) === shop;
    const readers: Role[] = sent ? (options.above ? [role] : [role, buyerOf(intent)]) : [];
    const price = priceSentinel(`${role}'s new price for an offer (${which}, ${kind})`, readers, options.above);
    const note = nameSentinel(`${role}'s new note on an offer (${which}, ${kind})`, readers);
    const version = await w.offerVersion(w.requests.offers[which]);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { headers } = keyed(kind === "keyless");
    return {
      body: await offerTerms(world, intent, price.amount, note.name),
      headers: { ...headers, ...ifMatch },
      sentinels: [price, note],
    };
  };
}

/**
 * A withdrawal by its branch or a decline by its buyer of an offer of the world's (withdrawOffer, declineOffer;
 * M06, B09; spec §5; T27), as `kind` names it: at the version it has now; at a version it hasn't reached;
 * without `If-Match`; or without a key.
 */
function offerCommand(which: OfferOf, kind: "current" | "stale" | "unmatched" | "keyless") {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.offerVersion(w.requests.offers[which]);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { headers } = keyed(kind === "keyless");
    return { headers: { ...headers, ...ifMatch } };
  };
}

/**
 * A thread of the world's (`Requests["threads"]`): the request it's on, its buyer, its branch's shop and
 * that branch's sales clerk, the only staff who reads it (T10).
 */
const THREAD_OF: Readonly<
  Record<
    ThreadOf,
    {
      readonly intent: keyof Requests["intents"];
      readonly buyer: PersonRole;
      readonly shop: OfferShop;
      readonly clerk: PersonRole;
    }
  >
> = {
  place: { intent: "read", buyer: "buyer.owner", shop: "place", clerk: "seller.eligible_branch" },
  unknown: { intent: "read", buyer: "buyer.owner", shop: "seller.stock_unknown", clerk: "seller.stock_unknown" },
  rivals: { intent: "other", buyer: "buyer.other", shop: "rival", clerk: "seller.competing_branch" },
  held: {
    intent: "revised",
    buyer: "buyer.owner",
    shop: "seller.offer_holder_lost_eligibility",
    clerk: "seller.offer_holder_lost_eligibility",
  },
  closed: { intent: "closed", buyer: "buyer.owner", shop: "place", clerk: "seller.eligible_branch" },
};

/**
 * The cells of a thread's read (B09, M06; spec §5; T7, T10): its buyer `buyer`, its branch's sales clerk
 * `clerk`; anyone else NOT_FOUND, as for a missing thread, the branch's other staff included (the read
 * names no branch); the guest and Studio's sessions UNAUTHENTICATED (it's the app's).
 */
function threadCells(which: ThreadOf, buyer: Cell, clerk: Cell): Record<ActiveRole, Cell> {
  const of = THREAD_OF[which];
  return { ...buyerCells(NOT_FOUND_SELF, NOT_FOUND_SELF), [of.buyer]: buyer, [of.clerk]: clerk };
}

/** A thread of the world's, for the path. */
function threadAt(which: ThreadOf) {
  return (world: World) => ({ thread_id: planted(world).requests.threads[which] });
}

/** A message of the world's in a thread of the world's (its own, or another's), for the path. */
function messageAt(which: ThreadOf, message: MessageOf) {
  return (world: World) => {
    const { requests } = planted(world);
    return { thread_id: requests.threads[which], message_id: requests.messages[message] };
  };
}

/** Who a thread's write names: the buyer no branch, the branch's clerk its branch, or the world's first branch. */
type ThreadSide = "buyer" | "branch" | "first";
function sideBranch(w: ReturnType<typeof planted>, which: ThreadOf, as: ThreadSide): { branch_id?: string } {
  if (as === "buyer") return {};
  return { branch_id: as === "first" ? w.shops.branch : w.requests.offerShops[THREAD_OF[which].shop].branch };
}

/**
 * The branch's thread on a lead (openLeadThread; M06; spec §5), naming `at`'s branch, or the world's first
 * branch, which no request admits: as `kind` names it, with a fresh key; the same key and body sent just
 * before by the branch's clerk (a replay); or without a key.
 */
function leadThreadRequest(
  which: keyof Requests["intents"],
  at: OfferShop | "first",
  kind: "fresh" | "replay" | "keyless" = "fresh",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const body = { branch_id: at === "first" ? w.shops.branch : w.requests.offerShops[at].branch };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && at !== "first" && role === CLERK_OF[at]) {
      const answer = await inject({
        method: "POST",
        url: `/v1/intents/${w.requests.intents[which]}/threads`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "lead" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s first open answered ${answer.body}`);
    }
    return { body, headers };
  };
}

/** The buyer's thread with an offer's branch (openOfferThread; B09; spec §5), with a key unless `keyless`. */
function offerThreadRequest(kind: "fresh" | "keyless" = "fresh") {
  return (): Promise<Prepared> => Promise.resolve({ body: {}, headers: keyed(kind === "keyless").headers });
}

/**
 * A message in a thread of the world's (sendThreadMessage; B09, M06; spec §5; T20, T54), written as `as`
 * says; as `kind` names it, with a fresh key, the same key and body sent just before by that side (a
 * replay), or without a key. Its text for the thread's buyer and its branch's clerk once `sent` by the
 * side it's written as; no one's otherwise.
 */
function messageRequest(
  which: ThreadOf,
  as: ThreadSide,
  sent: boolean,
  kind: "fresh" | "replay" | "keyless" = "fresh",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const of = THREAD_OF[which];
    const sender = as === "buyer" ? of.buyer : as === "branch" ? of.clerk : undefined;
    const readers: Role[] = sent && role === sender ? [of.buyer, of.clerk] : [];
    const text = nameSentinel(`what ${role} writes in a thread (${which}, as ${as}, ${kind})`, readers);
    const body = { body: text.name, ...sideBranch(w, which, as) };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === sender) {
      const answer = await inject({
        method: "POST",
        url: `/v1/threads/${w.requests.threads[which]}/messages`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: as === "buyer" ? "self" : "lead" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s first message answered ${answer.body}`);
    }
    return { body, headers, sentinels: [text] };
  };
}

/**
 * A report of a thread's message to Studio (reportThreadMessage; spec §19), written as `as` says, with a key
 * unless `keyless`. Its note is for Studio's moderation alone: S04's reported messages (slice 8's part 3), and
 * no other answer of the run and no log line carries it (T13).
 */
function threadReport(which: ThreadOf, as: ThreadSide, kind: "fresh" | "keyless" = "fresh") {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const note = {
      ...nameSentinel(`what ${role} writes reporting a thread's message (${which}, as ${as}, ${kind})`, []),
      alsoTo: STUDIO_MODERATION,
    };
    const body = { reason: "contact_details", note: note.name, ...sideBranch(w, which, as) };
    return Promise.resolve({ body, headers: keyed(kind === "keyless").headers, sentinels: [note] });
  };
}

/** A reservation of the world's (`Requests["reservations"]`), for the path. */
function reservationAt(which: ReservationOf) {
  return (world: World) => ({ reservation_id: planted(world).requests.reservations[which] });
}

/** The offers a reservation's cells name: slice 4's (`Requests["offers"]`), or one a reservation holds. */
type ReservableOf = OfferOf | `reserved:${ReservationOf}`;
function reservableId(w: ReturnType<typeof planted>, which: ReservableOf): string {
  return which.startsWith("reserved:")
    ? w.requests.reservedOffers[which.slice("reserved:".length) as ReservationOf]
    : w.requests.offers[which as OfferOf];
}

/**
 * What reserving an offer of the world's sends (previewReservation, createReservation; B22): the offer at
 * its current version, with its branch, variant, quantity and total as the buyer reviewed them, then
 * `overrides`; with a key unless `keyless`. With `replay`, the owning buyer sends the same key and body just
 * before (its first answer the step's, scanned as its own).
 */
function reserving(
  which: ReservableOf | "unknown",
  options: {
    readonly overrides?: Readonly<Record<string, unknown>>;
    readonly keyless?: boolean;
    readonly replay?: boolean;
  } = {},
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const terms =
      which === "unknown"
        ? {
            id: unknownId("off"),
            version: 1,
            branch: w.requests.branch,
            variant: w.catalog.variant,
            quantity: 1,
            total: 1,
          }
        : { id: reservableId(w, which), ...(await w.offerTerms(reservableId(w, which))) };
    const body = {
      source: { type: "offer", offer_id: terms.id, offer_version: terms.version },
      branch_id: terms.branch,
      variant_id: terms.variant,
      quantity: terms.quantity,
      accepted_total_xof: terms.total,
      ...options.overrides,
    };
    const { key, headers } = keyed(options.keyless === true);
    if (options.replay === true && credentials && role === "buyer.owner") {
      const first = await inject({
        method: "POST",
        url: "/v1/reservations",
        payload: body,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first reservation answered ${first.body}`);
    }
    return { body, headers };
  };
}

/** What a price reservation's cells name: a price of the day, or a shop's private answer (`PlantedWorld`). */
type PricedOf =
  | "counted"
  | "suspended"
  | "rivals"
  | "unknown price"
  | "answer"
  | "rival's answer"
  | "ended answer"
  | "unknown answer";

/**
 * What reserving at a price sends (previewReservation, createReservation; B22; ADR-072): one unit of its pack,
 * at the version and the amount the buyer read, the shop's zone accepted at a price of the day (T18), then
 * `overrides`; with a key unless `keyless`. With `replay`, each who signed in to the app and may reserve at it
 * sends the same key and body just before (its first answer the step's, scanned as its own).
 */
function reservingAt(
  which: PricedOf,
  options: {
    readonly overrides?: Readonly<Record<string, unknown>>;
    readonly keyless?: boolean;
    readonly replay?: (role: ActiveRole) => boolean;
  } = {},
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const { counted: pack, countedAmount, shown } = w.dailyPacks;
    const price = (id: string, variant: string, amount: number) => ({
      source: { type: "daily_price", price_id: id, price_version: 1, accepted_zone_id: w.requests.zone },
      variant_id: variant,
      accepted_total_xof: amount,
    });
    const answer = (id: string, amount: number) => ({
      source: { type: "price_answer", answer_id: id, answer_version: 1 },
      variant_id: shown,
      accepted_total_xof: amount,
    });
    const terms = {
      counted: () => price(w.prices.counted, pack, countedAmount),
      suspended: () => price(w.prices.suspended.id, pack, w.prices.suspended.amount),
      rivals: () => price(w.prices.rivals.id, shown, w.prices.rivals.amount),
      "unknown price": () => price(unknownId("prc"), pack, countedAmount),
      answer: () => answer(w.inquiries.answers.held, w.inquiries.amounts.place),
      "rival's answer": () => answer(w.inquiries.answers.rivals, w.inquiries.amounts.rival),
      "ended answer": () => answer(w.inquiries.answers.ended, 1),
      "unknown answer": () => answer(unknownId("pra"), 1),
    }[which]();
    const body = { ...terms, quantity: 1, ...options.overrides };
    const { key, headers } = keyed(options.keyless === true);
    if (options.replay?.(role) === true && credentials) {
      const first = await inject({
        method: "POST",
        url: "/v1/reservations",
        payload: body,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the first reservation at a price answered ${first.body}`);
    }
    return { body, headers };
  };
}

/**
 * The cells of a branch's reservations (M12; spec §14; T7, T20): at the world's first branch, its owner and
 * its cashier, who confirm pickups, `allowed`; its manager, finance and sales clerk FORBIDDEN, who don't
 * (FQ35); anyone else NOT_FOUND, as for a missing branch.
 */
function pickupCells(allowed: Cell): Record<ActiveRole, Cell> {
  return shopCells({
    "staff.owner": allowed,
    "cashier.branch": allowed,
    "staff.manager": FORBIDDEN_PRO,
    "staff.finance": FORBIDDEN_PRO,
    "seller.eligible_branch": FORBIDDEN_PRO,
  });
}

/**
 * The same, of a branch's purchases (M16; FQ140): its manager, who may publish its plans, reads those a plan made and no
 * other, so `itsManager` finds the list empty at the first branch, whose purchases no plan made, and each of them missing.
 */
const purchaseCells = (allowed: Cell, itsManager: Cell = allowed): Record<ActiveRole, Cell> => ({
  ...pickupCells(allowed),
  "staff.manager": itsManager,
});

/**
 * For who confirms pickups at the shop that's paid, where a plan made a purchase: its owner; its finance staff FORBIDDEN;
 * anyone else NOT_FOUND.
 */
const collectingCells = (allowed: Cell): Record<ActiveRole, Cell> =>
  shopCells({ "staff.owner": allowed, "staff.finance": FORBIDDEN_PRO });
/** The branch of that purchase, and its own ids. */
const collectedAt = (world: World) => {
  const { branch, purchase } = planted(world).campaigns.collected;
  return { branch_id: branch, purchase_id: purchase };
};

/**
 * « Je ne peux pas fournir » (reportPurchaseNotSupplied): with the shop's reason, which no answer gives back (T9), under a
 * fresh key; the key its caller has just used on the purchase `collectedAt` names; or none.
 */
const notSupplied =
  (kind: "fresh" | "replay" | "keyless") =>
  async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const reason = nameSentinel("the shop's reason for not supplying", []);
    const { headers } = keyed(kind === "keyless");
    const body = { reason: reason.name };
    if (kind === "replay" && role === "staff.owner") {
      const { branch_id: branch, purchase_id: purchase } = collectedAt(world);
      const first = await inject({
        ...{ method: "POST", url: `/v1/branches/${branch}/purchases/${purchase}/not-supplied`, payload: body },
        ...{ headers: { ...headers, authorization: `Bearer ${credentials?.access ?? ""}` } },
        as: { role, audience: "branch" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: ${role}'s first word on it answered ${first.body}`);
    }
    return { body, headers, sentinels: [reason] };
  };

/**
 * A reissue of the held reservation's pickup code (reissuePickupCode; B23; T13), each person's account set
 * back to no reissues this hour (`pickup_reissues`, 5 an hour) so a cell's own and its guessed id's requests
 * meet no limit; with a key unless `keyless`; with `replay`, the owning buyer's same key sent just before.
 */
function reissuing(kind: "fresh" | "replay" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    if (isPerson(role)) await w.readLimit(role, 0, "pickup_reissues");
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === "buyer.owner") {
      const first = await inject({
        method: "POST",
        url: `/v1/reservations/${w.requests.reservations.held}/pickup-code-reissues`,
        payload: {},
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        as: { role, audience: "self" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first reissue answered ${first.body}`);
    }
    return { body: {}, headers };
  };
}

/**
 * A cancellation of a reservation of the world's (cancelReservation; B22; spec §14; T54), as `kind` names
 * it: at the version it has now; at one it hasn't reached; without `If-Match`; or without a key.
 */
function cancelling(which: ReservationOf, kind: "current" | "stale" | "unmatched" | "keyless") {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.reservationVersion(w.requests.reservations[which]);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return { body: {}, headers: { ...keyed(kind === "keyless").headers, ...ifMatch } };
  };
}

/** A purchase of the world's (`Requests["purchases"]`), for the path. */
function purchaseAt(which: ReservationOf) {
  return (world: World) => ({ purchase_id: planted(world).requests.purchases[which].id });
}

/** A purchase of the world's at a branch's counter (M17): `at`'s branch, the world's first unless said. */
function counterAt(which: ReservationOf, at: "first" | "second" | "place" = "first") {
  return (world: World) => {
    const w = planted(world);
    const branch = at === "first" ? w.shops.branch : at === "second" ? w.shops.otherBranch : w.requests.branch;
    return { branch_id: branch, purchase_id: w.requests.purchases[which].id };
  };
}

/**
 * The cells of a handover (redeemPurchase; M17; T7, T20): the world's first branch's owner and cashier, who
 * confirm pickups, `allowed`; its manager, finance and sales clerk FORBIDDEN by the policy on the branch the
 * body names, before the purchase is looked up; anyone else NOT_FOUND, as for a missing purchase.
 */
const PICKUP_CONFIRMERS: readonly Role[] = ["staff.owner", "cashier.branch"];

function handoverCells(allowed: Cell): Record<ActiveRole, Cell> {
  return shopCells({
    "staff.owner": allowed,
    "cashier.branch": allowed,
    "staff.manager": FORBIDDEN_FIRST,
    "staff.finance": FORBIDDEN_FIRST,
    "seller.eligible_branch": FORBIDDEN_FIRST,
  });
}

/**
 * A handover of a purchase of the world's (redeemPurchase; M17; spec §14; T25), naming `at`'s branch, the
 * world's first unless said, as `kind` names it: the code its buyer reads; another six digits; without a key;
 * the code, the purchase at its limit of attempts (5 kept in the last 15 minutes); or, for the first branch's
 * cashier, the code sent just before with the same key and body, so the cell's is a replay of the handover:
 * `cashier.branch` plays before `staff.owner` (`ROLES`), else the step finds it handed over and throws. The
 * amount the cashier confirms is the purchase's, with the shop's receipt number, planted for whoever reads
 * the receipt. The rows' attempts stay under every limit but the one they plant: two wrong codes and the
 * cashier's handover on the handed purchase, and no account near its 30.
 */
function redeeming(which: ReservationOf, kind: "code" | "wrong" | "keyless" | "replay" | "limited", at?: "second") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const purchase = w.requests.purchases[which];
    if (kind === "limited") await w.pickupAttempts(purchase.id, 5);
    const receipt = nameSentinel(`the receipt number ${role} types handing over the ${which} purchase (${kind})`, [
      "buyer.owner",
      ...PICKUP_CONFIRMERS,
    ]);
    const body = {
      branch_id: at === "second" ? w.shops.otherBranch : w.shops.branch,
      code: kind === "wrong" ? "000000" : w.requests.pickupCodes[which],
      expected_balance_xof: purchase.amount,
      counter_receipt_reference: receipt.name,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === "cashier.branch") {
      const first = await inject({
        method: "POST",
        url: `/v1/purchases/${purchase.id}/redeem`,
        payload: body,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        as: { role, audience: "branch" },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the cashier's first handover answered ${first.body}`);
    }
    return { body, headers, sentinels: [receipt] };
  };
}

/**
 * What a part's rows make for the rows after them, in that part's run alone (each part plays in its own
 * process, ./matrix-part.ts): the handed purchase's review, made by createReview's step as its buyer, once
 * redeemPurchase's rows have handed the purchase over, and answered and reported by the rows after; and
 * `held`, the pickup problem createSupportCase's step opens at the `counter` reservation as its buyer,
 * holding it, which the case rows after read, add to and decide.
 */
const MADE: { review?: string; held?: string } = {};

/** The handed purchase's review (`MADE`), at `at`'s branch, the world's first unless said, for the path. */
function reviewAt(at: "first" | "second" = "first") {
  return (world: World) => {
    const w = planted(world);
    if (MADE.review === undefined) throw new Error("privacy: createReview's row made no review before this row");
    return { branch_id: at === "first" ? w.shops.branch : w.shops.otherBranch, review_id: MADE.review };
  };
}

/** Who reads a review of the first branch's (spec §20; FQ70): its buyer and the branch's owner and manager. */
const REVIEW_READERS: readonly Role[] = ["buyer.owner", "staff.owner", "staff.manager"];

/**
 * A review of a purchase of the world's by the cell's caller (createReview; B24; spec §20), five ratings and
 * a text planted for those who read the review, as `kind` names it: without a key; with a phone number in the
 * text (T13); with a fresh key; or, for the owning buyer, the review sent just before with the same key and
 * body, so the cell's is its replay, the review kept for the rows after (`MADE`).
 */
function reviewing(which: ReservationOf, kind: "fresh" | "keyless" | "phone" | "replay") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    // Studio's support and admin read it in S04's reported reviews once the rows after report it.
    const text = {
      ...nameSentinel(`the review ${role} writes of the ${which} purchase (${kind})`, REVIEW_READERS),
      alsoTo: STUDIO_MODERATION,
    };
    // A phone number the text names is refused, and no answer or log line may carry it (T13).
    const phone = phoneSentinel(`the phone number in the review ${role} writes (${kind})`);
    const body = {
      price_compliance: 5,
      accuracy: 4,
      availability: 3,
      service: 2,
      collection: 1,
      text: kind === "phone" ? `${text.name}, appelez le ${phone.e164}` : text.name,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === "buyer.owner") {
      const first = await inject({
        method: "POST",
        url: `/v1/purchases/${planted(world).requests.purchases[which].id}/review`,
        payload: body,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first review answered ${first.body}`);
      MADE.review = first.json<{ id: string }>().id;
    }
    return { body, headers, sentinels: kind === "phone" ? [text, phone] : [text] };
  };
}

/**
 * A response to the handed purchase's review by the cell's caller (respondToReview; spec §20), its text
 * planted for those who read the review and, with the review's report, Studio's support and admin in S04, as
 * `kind` names it: without a key, with a phone number (T13), or with a fresh key.
 */
function responding(kind: "fresh" | "keyless" | "phone") {
  return ({ role }: CellContext): Promise<Prepared> => {
    const text = {
      ...nameSentinel(`the response ${role} writes (${kind})`, REVIEW_READERS),
      alsoTo: STUDIO_MODERATION,
    };
    const phone = phoneSentinel(`the phone number in the response ${role} writes (${kind})`);
    const { headers } = keyed(kind === "keyless");
    return Promise.resolve({
      body: { text: kind === "phone" ? `${text.name}, appelez le ${phone.e164}` : text.name },
      headers,
      sentinels: kind === "phone" ? [text, phone] : [text],
    });
  };
}

/**
 * A report of the handed purchase's review to Studio by the cell's caller (reportReview; spec §20), its note
 * Studio's support and admin's alone, in S04's reported reviews (slice 8's part 3); the branch's answer is the
 * report's receipt alone.
 */
function reporting(kind: "fresh" | "keyless") {
  return ({ role }: CellContext): Promise<Prepared> => {
    const note = {
      ...nameSentinel(`the note ${role} writes reporting the review (${kind})`, []),
      alsoTo: STUDIO_MODERATION,
    };
    const { headers } = keyed(kind === "keyless");
    return Promise.resolve({ body: { reason: "abusive", note: note.name }, headers, sentinels: [note] });
  };
}

/** Where a stock movement is recorded, who reads its note, and who may record one there (FQ35). */
interface StockAt {
  readonly branch: (w: ReturnType<typeof planted>) => string;
  readonly readers: readonly Role[];
  readonly adjusters: readonly ActiveRole[];
}
const STOCK_AT_FIRST: StockAt = {
  branch: (w) => w.shops.branch,
  readers: FIRST_BRANCH_STAFF,
  adjusters: ["staff.owner", "staff.manager"],
};
const STOCK_AT_SECOND: StockAt = {
  branch: (w) => w.shops.otherBranch,
  readers: SECOND_BRANCH_STAFF,
  adjusters: ["staff.owner"],
};
const STOCK_AT_SUSPENDED: StockAt = {
  branch: (w) => w.shops.suspendedBranch,
  readers: SUSPENDED_BRANCH_STAFF,
  adjusters: ["staff.owner", "staff.suspended_branch"],
};
const STOCK_AT_COMPETITOR: StockAt = {
  branch: (w) => w.shops.competitorBranch,
  readers: ["seller.competing_branch"],
  adjusters: [],
};

/**
 * A movement of the world's active variant (recordStockMovement; M11) at `at`, as `kind` names it: a
 * receipt; the same key and body sent just before (a replay: the step records, the cell's request
 * replays); the same key with another quantity; a count at the line's version now, or at the next
 * one; a shelf sale of more than the free stock; a discrepancy; a receipt of the merged variant; or a
 * receipt without a key. Each with a note, for the branch's staff (the history shows it).
 */
function movementRequest(
  kind:
    "receipt" | "replay" | "mismatch" | "count" | "ahead" | "short" | "oversold" | "discrepancy" | "merged" | "keyless",
  at: StockAt = STOCK_AT_FIRST,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const branchId = at.branch(w);
    const note = nameSentinel(`a note on a movement ${role} records (${kind})`, at.readers);
    const variant = kind === "merged" ? w.catalog.merged : w.catalog.variant;
    const version = await w.lineVersion(branchId, variant);
    const body =
      kind === "count" || kind === "ahead" || kind === "short"
        ? {
            reason: "count",
            variant_id: variant,
            counted_on_hand: kind === "short" ? 0 : 30,
            expected_version: kind === "ahead" ? version + 1 : version,
            note: note.name,
          }
        : kind === "oversold"
          ? { reason: "shelf_sale", variant_id: variant, quantity: 1_000_000, note: note.name }
          : kind === "discrepancy"
            ? { reason: "discrepancy", variant_id: variant, quantity: 1, note: note.name }
            : { reason: "received", variant_id: variant, quantity: 5, note: note.name };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && at.adjusters.includes(role)) {
      await inject({
        method: "POST",
        url: `/v1/branches/${branchId}/stock-movements`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, quantity: 6 },
        as: { role, audience: "branch" },
      });
    }
    return { body, headers, sentinels: [note] };
  };
}

/**
 * The first branch's history just after a merge (a step: the world's admin previews and merges a new
 * pair whose duplicate held units there): its `merge_out` and `merge_in` name Studio alone, never the
 * operator, nor the merge's reason, which only the admin reads.
 */
function historyAfterMerge() {
  return async (context: CellContext): Promise<Prepared> => {
    const admin = await adminToken(context);
    const reason = nameSentinel("a merge's reason, before a branch reads its history", ["studio.admin"]);
    const pair = await planted(context.world).mergeable();
    const previewId = await adminMergePreview(context, admin.token, pair);
    await adminMerge(context, admin.token, previewId, reason.name, randomUUID());
    return { sentinels: [...admin.sentinels, reason] };
  };
}

/**
 * A batch of registrations (registerBranchProducts; M07) at `at`, as `kind` names it: a new variant
 * (one of a fresh mergeable pair) and the world's family (rejected: a family is never registered);
 * the same key and body sent just before by a caller who may at the first branch (a replay: the step
 * registers, the cell's request replays); or without a key.
 */
function registrationBatch(kind: "fresh" | "replay" | "keyless", at: (w: ReturnType<typeof planted>) => string) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const branchId = at(w);
    const fresh = (await w.mergeable()).target;
    const body = {
      selections: [
        { variant_id: fresh, condition: "new" },
        { variant_id: w.entries.family, condition: "new" },
        { variant_id: w.catalog.variant, condition: "new" },
      ],
      confirmed: true,
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && FIRST_PROPOSERS.includes(role)) {
      await inject({
        method: "POST",
        url: `/v1/branches/${branchId}/products`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "branch" },
      });
    }
    return { body, headers };
  };
}

/**
 * A batch of changes (updateBranchProducts; M07) naming the registration `which`: a confirmation at
 * its version now, one at a version it hasn't reached (rejected, version_conflict), or one without a
 * key.
 */
function changeBatch(kind: "confirm" | "stale" | "keyless", which: "first" | "competitor") {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id = w.registrations[which];
    const version = await w.registrationVersion(id);
    const body = {
      changes: [{ action: "confirm", registration_id: id, expected_version: kind === "stale" ? version + 5 : version }],
      confirmed: true,
    };
    return { body, headers: keyed(kind === "keyless").headers };
  };
}

/**
 * A confirmation of prices (confirmBranchPrices; M08) at the branch `at`: the followed pack at its version now
 * and an amount drawn for this cell, readable by `readers` alone, beside a pack Studio doesn't follow and, for
 * `stale`, at a version it hasn't reached (refused, with the price as it stands); the same key and body sent
 * just before by a caller who may (`replay`); or without a key.
 */
function priceBatch(
  kind: "fresh" | "stale" | "replay" | "keyless",
  at: (w: ReturnType<typeof planted>) => string,
  readers: readonly ActiveRole[],
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const branchId = at(w);
    const amount = priceSentinel("a price a cell sends", readers);
    const version = await w.priceVersion(branchId);
    const body = {
      prices: [
        {
          availability: "in_stock",
          variant_id: w.dailyPacks.shown,
          expected_version: kind === "stale" ? version + 5 : version,
          amount_xof: amount.amount,
        },
        {
          availability: "in_stock",
          variant_id: w.dailyPacks.lacking,
          expected_version: 0,
          amount_xof: amount.amount,
        },
      ],
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && readers.includes(role)) {
      await inject({
        method: "POST",
        url: `/v1/branches/${branchId}/prices`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "branch" },
      });
    }
    return { body, headers, sentinels: [amount] };
  };
}

/**
 * A product saved whole (saveBranchProduct; M07; ADR-090) at the branch `at`, as `kind` names it: `priced`, the pack
 * followed from the start at its versions now, with an amount drawn for this cell, readable by `readers` alone;
 * `opening`, the same of a new pack nobody follows, listed by this save; the same key and body sent just before by a
 * caller who may (`replay`); a price at a version it hasn't reached (`stale`); a new product and its count, without a
 * price (`counted`); a new product and what the shop says of it, without a price, a note drawn for this cell, a
 * recording of the caller's own (the revoked manager's, for a caller who may not send one) and a photo of theirs, for the
 * first branch's staff to read (`said`); or without a key.
 */
function productSave(
  kind: "priced" | "opening" | "replay" | "stale" | "counted" | "said" | "keyless",
  at: (w: ReturnType<typeof planted>) => string,
  readers: readonly ActiveRole[],
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const branchId = at(w);
    const fresh = kind !== "priced" && kind !== "stale" && kind !== "keyless";
    const variantId = fresh ? await w.dailyPacks.followable() : w.dailyPacks.shown;
    const versions = await w.productVersions(branchId, variantId);
    const amount = priceSentinel("a price a save sends", readers);
    const note = nameSentinel(`what ${role} writes of a product`, FIRST_BRANCH_STAFF);
    const own =
      kind === "said" && isPerson(role) ? await w.details.recorded(role, branchId, FIRST_BRANCH_STAFF) : undefined;
    const photo =
      kind === "said" && isPerson(role)
        ? await w.details.photographed(role, w.shops.merchant, FIRST_BRANCH_STAFF)
        : undefined;
    const body = {
      variant_id: variantId,
      condition: "new",
      expected_version: versions.product,
      ...(kind === "counted"
        ? { count: { counted_on_hand: 3, expected_version: versions.count } }
        : kind === "said"
          ? {
              details: {
                note: note.name,
                recording_id: own?.id ?? w.details.revoked,
                photo_upload_ids: photo === undefined ? [] : [photo.id],
              },
            }
          : {
              price: {
                amount_xof: amount.amount,
                expected_version: kind === "stale" ? versions.price + 5 : versions.price,
              },
            }),
    };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && readers.includes(role)) {
      await inject({
        method: "POST",
        url: `/v1/branches/${branchId}/product-saves`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "branch" },
      });
    }
    return {
      body,
      headers,
      sentinels: [
        amount,
        ...(kind === "said" ? [note] : []),
        ...(own === undefined ? [] : [own]),
        ...(photo === undefined ? [] : [photo]),
      ],
    };
  };
}

/** What a shop says of a product (`PlantedWorld["details"]`), for the path, with its recording for the scanner. */
const detailsAt = (which: DetailsOf) => (world: World) => {
  const { id, recording } = planted(world).details[which];
  return { details_id: id, upload_id: recording };
};

/** A buyer's report of what a shop says, for the path, with the recording it's about for the scanner (S04). */
const detailsReportAt = (which: DetailsReportOf) => (world: World) => {
  const { details } = planted(world);
  const about = { open: "counted", decided: "hidden", page: "page" } as const;
  return { report_id: details.reports[which], upload_id: details[about[which]].recording };
};

/**
 * A report of what a shop says, by the cell's caller (reportShopDetails; B09, B11): a fresh one, the same key and body
 * sent just before (`replay`), or without a key; its note Studio's alone, in S04's reports (T13). Each account first set
 * to `taken` of its 20 reports in ten minutes (`details_reports`).
 */
function detailsReport(kind: "fresh" | "replay" | "keyless", which: DetailsOf, taken = 0) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    if (isPerson(role)) await w.readLimit(role, taken, "details_reports");
    const note = {
      ...nameSentinel(`what ${role} writes reporting a shop's words (${kind})`, []),
      alsoTo: STUDIO_DETAILS,
    };
    const body = { reason: "contact_details", note: note.name };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && isPerson(role)) {
      await inject({
        method: "POST",
        url: `/v1/product-details/${w.details[which].id}/reports`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: { role, audience: "self" },
      });
    }
    return { body, headers, sentinels: [note] };
  };
}

/** Everyone signed in to the app may report what a shop says, but its own staff (`shop`), who are refused. */
const reporterCells = (reported: Cell, shop: readonly Role[]): Record<ActiveRole, Cell> => ({
  ...byKind(UNAUTHENTICATED, reported, UNAUTHENTICATED),
  ...Object.fromEntries(shop.map((role) => [role, self(403, "FORBIDDEN")])),
});

/** A price asked for (getPriceInquiry), for the path. */
const inquiryAt = (which: "owners" | "others" | "ended" | "taken" | "unheld") => (world: World) => ({
  inquiry_id: planted(world).inquiries[which],
});

/** Something a buyer keeps (removeFavourite; B26), for the path. */
const favouriteAt = (which: keyof PlantedWorld["favourites"]) => (world: World) => ({
  favourite_id: planted(world).favourites[which],
});

/**
 * Something the cell's caller keeps (saveFavourite; B26), as `kind` names it: a pack followed since; the same key and
 * body sent just before (`replay`), or the same key for another pack (`mismatch`); the pack whose price counts, outside
 * every caller's zones (`priced`); the requests place's shop, by its public id; the first branch, whose page isn't
 * published (`hidden`); a pack Studio doesn't follow; or without a key.
 */
function newFavourite(kind: "fresh" | "replay" | "mismatch" | "priced" | "shop" | "hidden" | "unfollowed" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const sentinels: Sentinel[] = [];
    let pack = kind === "unfollowed" ? w.dailyPacks.lacking : w.dailyPacks.counted;
    if (kind === "fresh" || kind === "replay" || kind === "mismatch") {
      const { variant, sentinel } = await w.dailyPacks.followed();
      sentinels.push(sentinel);
      pack = variant;
    }
    const body =
      kind === "shop" || kind === "hidden"
        ? { type: "shop", public_id: kind === "shop" ? w.requests.storefront.publicId : w.shops.publicIds.branch }
        : { type: "pack", variant_id: pack };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && isPerson(role)) {
      const sent = await inject({
        method: "POST",
        url: "/v1/me/favourites",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { type: "pack", variant_id: w.dailyPacks.counted },
        as: { role, audience: "self" },
      });
      // Without it the cell's own request would be the key's first, and prove nothing of a second.
      if (sent.statusCode !== 201)
        throw new Error(`privacy: what was kept before a cell got ${String(sent.statusCode)}`);
    }
    return { body, headers, sentinels };
  };
}

/** An alert (updatePriceAlert, deletePriceAlert; B25), for the path. */
const alertAt = (which: keyof PlantedWorld["alerts"]) => (world: World) => ({
  alert_id: planted(world).alerts[which],
});

/** A target the cell's caller sends, theirs alone, in their alerts alone (T8), above every planted price. */
const targetOf = (role: CellContext["role"], label: string) => ({
  ...priceSentinel(label, isPerson(role) ? [role] : [], true),
  onlyIn: ALERT_READS,
});

/**
 * An alert made by the cell's caller (createPriceAlert; B25), as `kind` names it: on a pack followed since; the same
 * key and body sent just before (`replay`), or the same key at another target (`mismatch`); on the pack whose price
 * counts, which reaches it (`priced`); on a pack Studio doesn't follow; watching an archived zone; or without a key.
 * Its target is the caller's alone.
 */
function newAlert(kind: "fresh" | "replay" | "mismatch" | "priced" | "unfollowed" | "archived" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const sentinels: Sentinel[] = [];
    let pack = kind === "unfollowed" ? w.dailyPacks.lacking : w.dailyPacks.counted;
    if (kind === "fresh" || kind === "replay" || kind === "mismatch") {
      const { variant, sentinel } = await w.dailyPacks.followed();
      sentinels.push(sentinel);
      pack = variant;
    }
    const target = targetOf(role, "a target a cell sends");
    const before = targetOf(role, "a target a cell sent before");
    const body = {
      variant_id: pack,
      target_xof: target.amount,
      zone_ids: kind === "archived" ? [w.requests.zone, w.shops.archived] : [w.requests.zone],
    };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && isPerson(role)) {
      const sent = await inject({
        method: "POST",
        url: "/v1/me/price-alerts",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, target_xof: before.amount },
        as: { role, audience: "self" },
      });
      // Without it the cell's own request would be the key's first, and prove nothing of a second.
      if (sent.statusCode !== 201)
        throw new Error(`privacy: the alert made before a cell got ${String(sent.statusCode)}`);
    }
    return { body, headers, sentinels: [...sentinels, target, before] };
  };
}

/**
 * A change to an alert (updatePriceAlert; B25), at the version it has now: `kind`'s, or another target at a version
 * it hasn't reached (`stale`), or without one (`unmatched`). The new target is the caller's alone.
 */
function alertChange(
  which: keyof PlantedWorld["alerts"],
  kind: "target" | "renew" | "archived" | "stale" | "unmatched",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.alertVersion(w.alerts[which]);
    const target = targetOf(role, "a new target a cell sends");
    const body =
      kind === "renew"
        ? { renew: true }
        : kind === "archived"
          ? { zone_ids: [w.shops.archived] }
          : { target_xof: target.amount };
    const headers = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return { body, headers, sentinels: [target] };
  };
}

/** A price asked of a shop (answerPriceInquiry; M09), for the path: at `at`'s branch. */
const askedAt =
  (which: (inquiries: PlantedWorld["inquiries"]) => string, at: LeadBranch = "place") =>
  (world: World) => {
    const w = planted(world);
    return { branch_id: leadBranch(w, at), inquiry_id: which(w.inquiries) };
  };

/** A shop's private answer (withdrawPriceAnswer; M09), for the path: at `at`'s branch. */
const answerAt =
  (which: keyof PlantedWorld["inquiries"]["answers"], at: LeadBranch = "place") =>
  (world: World) => {
    const w = planted(world);
    return { branch_id: leadBranch(w, at), answer_id: w.inquiries.answers[which] };
  };

/**
 * A price asked for by the cell's caller (createPriceInquiry; B12), as `kind` names it: the pack followed from the
 * start, whose price at the requests place has expired, in its zone; the same key and body sent just before
 * (`replay`), or the same key with another zone (`mismatch`); the pack whose price counts there (`priced`); a pack
 * Studio doesn't follow; the world's shared zone, where no branch is admitted (`nobody`), or an archived one; or
 * without a key.
 */
function priceQuestion(
  kind: "fresh" | "replay" | "mismatch" | "priced" | "unfollowed" | "nobody" | "archived" | "keyless",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const { shown, counted, lacking } = w.dailyPacks;
    const body = {
      variant_id: kind === "priced" ? counted : kind === "unfollowed" ? lacking : shown,
      zone_ids:
        kind === "nobody"
          ? [world.ids.zone]
          : kind === "archived"
            ? [w.requests.zone, w.shops.archived]
            : [w.requests.zone],
    };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && isPerson(role)) {
      await inject({
        method: "POST",
        url: "/v1/price-inquiries",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, zone_ids: [w.requests.zone, world.ids.zone] },
        as: { role, audience: "self" },
      });
    }
    return { body, headers };
  };
}

/**
 * A shop's answer to a price asked for (answerPriceInquiry; M09), at an amount drawn for this cell, readable by
 * `readers` alone, as `kind` names it: a first one; at a version it hasn't reached; the same key and body sent just
 * before by a caller who may (`replay`), or the same key at another amount (`mismatch`); or without a key.
 */
function privateAnswer(
  which: (inquiries: PlantedWorld["inquiries"]) => string,
  kind: "fresh" | "stale" | "replay" | "mismatch" | "keyless",
  readers: readonly ActiveRole[] = ["seller.eligible_branch"],
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const amount = priceSentinel("a private answer a cell sends", readers);
    const before = priceSentinel("a private answer a cell sent before", readers);
    const body = { amount_xof: amount.amount, expected_version: kind === "stale" ? 5 : 0 };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && role === "seller.eligible_branch") {
      const sent = await inject({
        method: "POST",
        url: `/v1/branches/${w.requests.branch}/price-inquiries/${which(w.inquiries)}/answers`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, amount_xof: before.amount },
        as: { role, audience: "branch" },
      });
      // Without it the cell's own request would be the key's first, and prove nothing of a second.
      if (sent.statusCode !== 201)
        throw new Error(`privacy: the answer sent before a cell got ${String(sent.statusCode)}`);
    }
    return { body, headers, sentinels: [amount, before] };
  };
}

/** The cells of a read of a branch's stock: `cell` for those who read the branch (`readers`), anyone else NOT_FOUND. */
const stockReaders = (readers: readonly Role[], cell: Cell) =>
  shopCells(Object.fromEntries(readers.map((role) => [role, cell])));

/** A step: the world's admin previews merging `pair`; answers the preview's id. */
async function adminMergePreview(
  context: CellContext,
  token: string,
  pair: { source: string; target: string },
): Promise<string> {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/variant-merge-previews",
    headers: { authorization: `Bearer ${token}` },
    payload: { source_variant_id: pair.source, target_variant_id: pair.target },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 200) throw new Error(`privacy: the admin's merge preview answered ${answer.body}`);
  return answer.json<Record<string, unknown>>()["preview_id"] as string;
}

/** A step: the world's admin applies a merge preview with a reason, under a key. */
async function adminMerge(context: CellContext, token: string, previewId: string, reason: string, key: string) {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/variant-merges",
    headers: { authorization: `Bearer ${token}`, "idempotency-key": key },
    payload: { preview_id: previewId, reason },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's merge answered ${answer.body}`);
}

/**
 * A merge preview (previewVariantMerge; S02): of a new pair whose duplicate has units at the first
 * branch, of a duplicate Le Prix du Jour follows, its reason planted, of the active variant into itself, of
 * an unknown duplicate, or of the merged variant.
 */
function mergePreviewRequest(kind: "fresh" | "followed" | "same" | "unknown" | "merged") {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const target = w.catalog.variant;
    if (kind === "same") return { body: { source_variant_id: target, target_variant_id: target } };
    if (kind === "unknown") return { body: { source_variant_id: random("var"), target_variant_id: target } };
    if (kind === "merged") return { body: { source_variant_id: w.catalog.merged, target_variant_id: target } };
    if (kind === "followed") {
      const { variant, sentinel } = await w.dailyPacks.followed();
      return { body: { source_variant_id: variant, target_variant_id: target }, sentinels: [sentinel] };
    }
    const pair = await w.mergeable();
    return { body: { source_variant_id: pair.source, target_variant_id: pair.target } };
  };
}

/**
 * A merge (mergeVariants; S02) of a preview of the world's admin's, with a planted reason, after the
 * steps `kind` names: the same key and body merged before (a replay), the same key with another
 * reason, the duplicate merged into another variant since (the preview stale), another operator's
 * preview, or no key. A reason is in the merge's answer, which Studio's admin alone reads.
 */
function mergeRequest(kind: "fresh" | "replay" | "mismatch" | "stale" | "foreign" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const admin = await adminToken(context);
    const reasonOf = (label: string) => nameSentinel(label, ["studio.admin"]);
    const reason = reasonOf(`a merge's reason (${kind})`);
    const sentinels: Sentinel[] = [...admin.sentinels, reason];
    const key = randomUUID();
    let previewId: string;
    if (kind === "foreign") previewId = await w.foreignMergePreview();
    else {
      const pair = await w.mergeable();
      previewId = await adminMergePreview(context, admin.token, pair);
      if (kind === "replay") await adminMerge(context, admin.token, previewId, reason.name, key);
      if (kind === "mismatch") {
        const first = reasonOf("the first merge's reason under the key");
        sentinels.push(first);
        await adminMerge(context, admin.token, previewId, first.name, key);
      }
      if (kind === "stale") {
        const since = reasonOf("the reason of the merge since");
        sentinels.push(since);
        const other = await adminMergePreview(context, admin.token, {
          source: pair.source,
          target: (await w.mergeable()).target,
        });
        await adminMerge(context, admin.token, other, since.name, randomUUID());
      }
    }
    return {
      body: { preview_id: previewId, reason: reason.name },
      ...(kind === "keyless" ? {} : { headers: { "idempotency-key": key } }),
      sentinels,
    };
  };
}

/** A query's parameters, for a list. */
const queried = (query: Record<string, string>) => (): Promise<Prepared> => Promise.resolve({ query });

/**
 * A shop type the cell's caller creates (S02), showing the world's category and its never-published
 * family, its reason planted for no one (the audit trail alone keeps it): after the admin's same key
 * and body before (`replay`) or another name (`mismatch`); or with no key.
 */
function shopTypeCreateRequest(kind: "fresh" | "replay" | "mismatch" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const reason = nameSentinel(`a shop type's reason (${kind})`, []);
    const body = {
      name: random("Type"),
      category_ids: [world.ids.category],
      family_ids: [planted(world).entries.draft],
      reason: reason.name,
    };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/shop-types",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, name: random("Type") },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's shop type answered ${answer.body}`);
    }
    return { body, headers, sentinels: [reason] };
  };
}

/** A change of a shop type's name by the cell's caller (S02), under version 1 unless `stale`, or with no `If-Match`; its reason planted for no one. */
function shopTypeUpdateRequest(kind: "current" | "stale" | "unmatched") {
  return (): Promise<Prepared> => {
    const reason = nameSentinel(`a shop type change's reason (${kind})`, []);
    return Promise.resolve({
      body: { name: random("Type"), reason: reason.name },
      headers: kind === "unmatched" ? {} : { "if-match": kind === "stale" ? '"7"' : '"1"' },
      sentinels: [reason],
    });
  };
}

/** Admin's alone; support and finance FORBIDDEN, as Studio's sessions are before anything is looked up. */
const ADMIN_ONLY = (admin: Cell) => studioCells({ admin, support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO });
/** Admin's and support's (S03); finance FORBIDDEN. */
const DOSSIER_CELLS = (cell: Cell) => studioCells({ admin: cell, support: cell, finance: FORBIDDEN_STUDIO });
/** Support's and admin's; to finance, a case that isn't about money is one that isn't there (FQ71; T7). */
const CASE_CELLS = (cell: Cell) => studioCells({ admin: cell, support: cell, finance: studio(404, "NOT_FOUND") });
/** All three's: the cases about money, and what each may ask of the queue. */
const MONEY_CASE_CELLS = (cell: Cell) => studioCells({ admin: cell, support: cell, finance: cell });

/**
 * An invitation by the cell's caller of a fresh number to be a cashier at the world's first branch,
 * after the steps `kind` names: the same key and body sent before (a replay), the same key with
 * another role, or no key; or a number `dev` doesn't hold (T60). The world's numbers have their codes
 * fixed, so `dev`'s test numbers hold them; no answer carries one whole (T13), nor anything that says
 * whether it has an account (T21).
 */
function invitationRequest(
  kind: "fresh" | "replay" | "mismatch" | "keyless" | "unlisted",
  branch: (w: ReturnType<typeof planted>) => string = (w) => w.shops.branch,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const phone = kind === "unlisted" ? phoneSentinel(`a number dev doesn't hold, invited as ${role}`) : w.number();
    const body = { phone: phone.e164, role: "cashier", branch_id: branch(w) };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && credentials && role === "staff.owner") {
      await inject({
        method: "POST",
        url: `/v1/merchants/${w.shops.merchant}/staff-grants`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, role: "finance" },
        as: { role, audience: "owner" },
      });
    }
    return { body, headers, sentinels: [phone] };
  };
}

/** A reason typed for a switch: kept in its history, which Studio's admin alone reads (S14). */
function switchReason(label: string): Sentinel & { name: string } {
  return nameSentinel(label, ["studio.admin"]);
}

/** A step: the world's admin previews closing requests at `zone`; answers the preview's id. */
async function adminSwitchPreview(context: CellContext, token: string, zone: string): Promise<string> {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/feature-switch-previews",
    headers: { authorization: `Bearer ${token}` },
    payload: { key: "requests", scope: "zone", scope_id: zone, enabled: false },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 200) throw new Error(`privacy: the admin's switch preview answered ${answer.body}`);
  return answer.json<Record<string, unknown>>()["preview_id"] as string;
}

/** A step: the world's admin applies a switch's preview with a reason, under a key. */
async function adminSwitchApply(context: CellContext, token: string, previewId: string, reason: string, key: string) {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/feature-switch-changes",
    headers: { authorization: `Bearer ${token}`, "idempotency-key": key },
    payload: { preview_id: previewId, reason },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's switch answered ${answer.body}`);
}

/**
 * An apply of a switch's preview of the world's admin's (closing requests at a fresh zone), with a
 * planted reason, after the steps `kind` names: the same key and body applied before (a replay), the
 * same key with another reason, another change of the same switch since the preview, another
 * operator's preview, or no key.
 */
function switchApplyRequest(kind: "fresh" | "replay" | "mismatch" | "moved" | "foreign" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const admin = await adminToken(context);
    const reason = switchReason(`the switch's reason sent (${kind})`);
    const sentinels: Sentinel[] = [...admin.sentinels, reason];
    const zone = await w.freshZone();
    const previewId =
      kind === "foreign" ? await w.foreignSwitchPreview() : await adminSwitchPreview(context, admin.token, zone);
    const key = randomUUID();
    if (kind === "replay") await adminSwitchApply(context, admin.token, previewId, reason.name, key);
    if (kind === "mismatch") {
      const first = switchReason("the first switch's reason under the key");
      sentinels.push(first);
      await adminSwitchApply(context, admin.token, previewId, first.name, key);
    }
    if (kind === "moved") {
      const other = switchReason("the reason of the switch since");
      sentinels.push(other);
      const since = await adminSwitchPreview(context, admin.token, zone);
      await adminSwitchApply(context, admin.token, since, other.name, randomUUID());
    }
    return {
      body: { preview_id: previewId, reason: reason.name },
      ...(kind === "keyless" ? {} : { headers: { "idempotency-key": key } }),
      sentinels,
    };
  };
}

/**
 * Studio's retry of an indexing job (retryStudioIndexingJob; F25), with its reason (kept in the history, which
 * no answer reads), after the steps `kind` names: fresh; the same key and body sent just before by the world's
 * admin (a replay), or with another reason first (a mismatch); at a version the job hasn't reached; without
 * `If-Match` or a key. A retry without its reason is refused by the body's schema before any lookup, the same
 * for every id, so tests/src/catalog/indexing.test.ts holds it. `job` names the world's job, whose version the request reads now.
 */
function retryRequest(
  job: "retry" | "replay" | "mismatch" | "refused" | "pending",
  kind: "fresh" | "replay" | "mismatch" | "stale" | "unmatched" | "keyless",
) {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const id = job === "pending" ? w.indexing.pending : w.indexing.failed[job];
    const version = await w.indexJobVersion(id);
    const reason = nameSentinel(`a retry's reason (${job}, ${kind})`, []);
    const sentinels: Sentinel[] = [reason];
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    const { key, headers } = keyed(kind === "keyless");
    const body = { reason: reason.name };
    if ((kind === "replay" || kind === "mismatch") && context.role === "studio.admin" && context.credentials) {
      const first = kind === "replay" ? reason : nameSentinel(`the first retry's reason under the key (${job})`, []);
      if (first !== reason) sentinels.push(first);
      const answer = await context.inject({
        method: "POST",
        url: `/v1/studio/indexing-jobs/${id}/retry`,
        headers: { authorization: `Bearer ${context.credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: { reason: first.name },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's first retry answered ${answer.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels };
  };
}

/**
 * A vocabulary term by the cell's caller (S02 / Vocabulaire; ai §17): a category term of the world's
 * category, after the steps `kind` names: the same key and body sent before (a replay), the same key with
 * another phrase, or no key; or a category that isn't there. Its phrase and reason are planted for Studio's
 * admin alone, who reads the term and its history.
 */
function vocabularyCreateRequest(kind: "fresh" | "replay" | "mismatch" | "keyless" | "unknown") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const phrase = nameSentinel(`a new vocabulary term's phrase (${kind})`, ["studio.admin"]);
    const reason = nameSentinel(`a new vocabulary term's reason (${kind})`, ["studio.admin"]);
    const sentinels: Sentinel[] = [phrase, reason];
    const body = {
      kind: "category",
      phrase: phrase.name,
      category_id: kind === "unknown" ? random("cat") : world.ids.category,
      reason: reason.name,
    };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const first =
        kind === "replay" ? phrase : nameSentinel("the first new term's phrase under the key", ["studio.admin"]);
      if (first !== phrase) sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/ai/vocabulary",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: { ...body, phrase: first.name },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's first term answered ${answer.body}`);
    }
    return { body, headers, sentinels };
  };
}

/**
 * A term restated by the cell's caller (S02 / Vocabulaire): a category term of the world's category under a
 * new phrase, its phrase and reason planted for Studio's admin alone, under `If-Match` version `version`,
 * or with none.
 */
function vocabularyUpdateRequest(version: number | null) {
  return ({ world }: CellContext): Promise<Prepared> => {
    const phrase = nameSentinel(`a term's new phrase (version ${String(version)})`, ["studio.admin"]);
    const reason = nameSentinel(`a term change's reason (version ${String(version)})`, ["studio.admin"]);
    return Promise.resolve({
      body: { kind: "category", phrase: phrase.name, category_id: world.ids.category, reason: reason.name },
      headers: version === null ? {} : { "if-match": current(version) },
      sentinels: [phrase, reason],
    });
  };
}

/**
 * A term's retirement by the cell's caller (S02 / Vocabulaire), under `If-Match` version `version`, after
 * the steps `kind` names: the same key and body sent before (a replay), the same key with another reason, or
 * no key. Its reason is planted for Studio's admin alone, who reads the history.
 */
function vocabularyRetireRequest(
  term: "retire" | "replay" | "mismatch" | "retired" | "category",
  kind: "fresh" | "replay" | "mismatch" | "keyless",
  version = 1,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const id =
      term === "retired"
        ? w.vocabulary.retired
        : term === "category"
          ? w.vocabulary.category
          : w.vocabulary.retiring[term];
    const reason = nameSentinel(`a term's retirement reason (${term}, ${kind})`, ["studio.admin"]);
    const sentinels: Sentinel[] = [reason];
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": current(version) };
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const first =
        kind === "replay"
          ? reason
          : nameSentinel(`the first retirement's reason under the key (${term})`, ["studio.admin"]);
      if (first !== reason) sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/ai/vocabulary/${id}/retirement`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: { reason: first.name },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's first retirement answered ${answer.body}`);
    }
    return { body: { reason: reason.name }, headers: { ...headers, ...ifMatch }, sentinels };
  };
}

/**
 * A switch's preview: closing requests at a fresh zone; opening requests at the suspended branch (its
 * name and zone in the answer); at a zone that isn't there; or opening a zone none closed (already
 * as asked).
 */
function switchPreviewRequest(
  target: "fresh" | "suspended" | "unknown" | "unchanged" | "platform" | "otherPlatform" | "aiAtZone",
) {
  return async ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    // An AI workflow switches at the platform's own scope alone (0036; T69): there, under another id, at a zone.
    // `ai_merchant_guidance`, which the world turns on with the other three, so the preview turns it off.
    if (target === "platform")
      return { body: { key: "ai_merchant_guidance", scope: "platform", scope_id: "platform", enabled: false } };
    if (target === "otherPlatform") {
      return { body: { key: "ai_merchant_guidance", scope: "platform", scope_id: random("plt"), enabled: true } };
    }
    if (target === "aiAtZone") {
      return { body: { key: "ai_merchant_guidance", scope: "zone", scope_id: await w.freshZone(), enabled: true } };
    }
    if (target === "suspended") {
      return { body: { key: "requests", scope: "branch", scope_id: w.shops.suspendedBranch, enabled: true } };
    }
    if (target === "unknown") {
      return { body: { key: "requests", scope: "zone", scope_id: random("zon"), enabled: false } };
    }
    return { body: { key: "requests", scope: "zone", scope_id: await w.freshZone(), enabled: target === "unchanged" } };
  };
}

/**
 * A category the cell's caller creates under the world's (S02), after the steps `kind` names: the
 * same key and body the admin sent before (a replay), the same key with another name, or no key; or
 * under a parent that isn't there, under one already three deep, or with its sibling's name written
 * otherwise. A category's name is public once made (listCategories), so none is planted.
 */
function categoryCreateRequest(kind: "fresh" | "replay" | "mismatch" | "keyless" | "unknown" | "deep" | "taken") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const parent = kind === "unknown" ? random("cat") : kind === "deep" ? w.categories.leaf : world.ids.category;
    const body = { name: kind === "taken" ? w.categories.taken.toUpperCase() : random("Rayon"), parent_id: parent };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/categories",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, name: random("Rayon") },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's category answered ${answer.body}`);
    }
    return { body, headers };
  };
}

/**
 * A draft schema the cell's caller saves (S02): the world's screen size, in `unit`, and a yes-or-no
 * whose label is planted for Studio's admin, who alone reads a draft; under the version read
 * (`current`), another (`stale`) or none (`unmatched`); `retyped` gives the published screen size
 * another unit, which a published key keeps.
 */
function schemaSaveRequest(kind: "current" | "stale" | "unmatched" | "retyped") {
  return (): Promise<Prepared> => {
    const label = nameSentinel(`a draft attribute's label sent (${kind})`, ["studio.admin"]);
    const attributes = [
      {
        type: "number",
        key: "ecran_pouces",
        label: "Écran",
        required: true,
        on_card: true,
        comparison: "at_least",
        unit: kind === "retyped" ? "cm" : "pouces",
      },
      { type: "boolean", key: "wifi", label: label.name, required: false, on_card: false, comparison: "equal" },
    ];
    return Promise.resolve({
      body: { attributes },
      headers: kind === "unmatched" ? {} : { "if-match": kind === "stale" ? '"7"' : '"1"' },
      sentinels: [label],
    });
  };
}

/**
 * A publication of a category's draft schema by the cell's caller (S02), with a reason no answer
 * carries (the audit keeps it), after the steps `kind` names: the admin's same key and body before (a
 * replay), or the same key with another reason; or under another version (`stale`), with no key, with
 * a number that isn't the draft's (`unnumbered`), or naming `draft` (the draft's number as planted).
 */
function schemaPublishRequest(
  kind: "fresh" | "replay" | "mismatch" | "stale" | "keyless" | "unnumbered" | "undrafted",
  categoryOf: (w: ReturnType<typeof planted>) => string,
  draft: number,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const reason = nameSentinel(`a schema's publication reason (${kind})`, []);
    const body = { draft_number: kind === "unnumbered" ? draft - 1 : draft, reason: reason.name };
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": kind === "stale" ? '"7"' : '"1"' };
    const sentinels: Sentinel[] = [reason];
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const first = nameSentinel("the first publication's reason under the key", []);
      sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/categories/${categoryOf(w)}/schema-publications`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: kind === "replay" ? body : { ...body, reason: first.name },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's publication answered ${answer.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels };
  };
}

/** The world's screen size, as an entry states it (its category's published schema). */
const STATED = [{ type: "number", key: "ecran_pouces", value: 43 }];

/**
 * A family the cell's caller creates in the world's category (S02), its alias planted for Studio's
 * admin alone, who alone reads it, after the steps `kind` names: the admin's same key and body before
 * (a replay), or the same key with another title; or no key; or in a category that isn't there, or
 * one whose schema is only a draft (`unpublished`).
 */
function familyCreateRequest(kind: "fresh" | "replay" | "mismatch" | "keyless" | "unknown" | "unpublished") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const alias = nameSentinel(`a new family's alias (${kind})`, ["studio.admin"]);
    const categoryId =
      kind === "unknown" ? random("cat") : kind === "unpublished" ? w.categories.unpublished : world.ids.category;
    const body = {
      category_id: categoryId,
      title: random("Famille"),
      attributes: STATED,
      required_attribute_keys: ["ecran_pouces"],
      aliases: [alias.name],
    };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/catalog-families",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, title: random("Famille") },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's family answered ${answer.body}`);
    }
    return { body, headers, sentinels: [alias] };
  };
}

/**
 * An exact variant the cell's caller creates in the world's published family (S02), its alias planted
 * for Studio's admin alone, after the admin's same key and body before (`replay`); or in a family that
 * isn't there, or one discarded before any publication (`archived`); or with a model and no brand (FQ158).
 */
function variantCreateRequest(kind: "fresh" | "replay" | "unknown" | "archived" | "unbranded") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const alias = nameSentinel(`a new variant's alias (${kind})`, ["studio.admin"]);
    const familyId = kind === "unknown" ? random("prd") : kind === "archived" ? w.entries.archived : w.entries.family;
    const body = {
      family_id: familyId,
      title: random("Variante"),
      ...(kind === "unbranded" ? {} : { brand: random("Marque") }),
      model: random("Modele"),
      generic: false,
      pack: { count: 1 },
      attributes: STATED,
      conditions: ["new"],
      aliases: [alias.name],
    };
    const { key, headers } = keyed(false);
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/catalog-variants",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: body,
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's variant answered ${answer.body}`);
    }
    return { body, headers, sentinels: [alias] };
  };
}

/**
 * An entry's next version the cell's caller saves (S02): a title planted for Studio's admin alone,
 * who alone reads a draft; under the version read (`current`), another (`stale`) or none
 * (`unmatched`); `material` gives a published variant a brand (CAT-07); `archived` names an entry
 * discarded before any publication.
 */
function entrySaveRequest(kind: "current" | "stale" | "unmatched" | "material" | "archived") {
  return (): Promise<Prepared> => {
    const title = nameSentinel(`a draft's title sent (${kind})`, ["studio.admin"]);
    return Promise.resolve({
      body: kind === "material" ? { brand: random("Marque") } : { title: title.name },
      headers: kind === "unmatched" ? {} : { "if-match": kind === "stale" ? '"7"' : '"1"' },
      sentinels: kind === "material" ? [] : [title],
    });
  };
}

/**
 * A discard of an entry's draft by the cell's caller (S02), under version 1 unless `stale`, after the
 * admin's same key before (`replay`); or with no key.
 */
function discardRequest(
  kind: "fresh" | "replay" | "keyless" | "stale" | "undrafted" | "unknown",
  entryOf: (w: ReturnType<typeof planted>) => string,
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": kind === "stale" ? '"7"' : '"1"' };
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/catalog-entries/${entryOf(planted(world))}/draft-discards`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's discard answered ${answer.body}`);
    }
    return { headers: { ...headers, ...ifMatch } };
  };
}

/**
 * A publication (publishCatalogEntry; S02) by the cell's caller of an entry's draft 1 under version 1,
 * after the admin's same key and body before (`replay`, on `publishing.replay`); or under another
 * version (`stale`), or with no key.
 */
function publishRequest(kind: "fresh" | "replay" | "stale" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": kind === "stale" ? '"7"' : '"1"' };
    const body = { draft_number: 1 };
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/catalog-entries/${planted(world).entries.publishing.replay}/publications`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's publication answered ${answer.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch } };
  };
}

/**
 * A library upload by the cell's caller (S02 / Photothèque; ADR-046): after the admin's same key and
 * body before (`replay`) or another size (`mismatch`); or with no key. Its signed URL is for the admin
 * alone, at its place (scanner.ts `SIGNED_URL_AT`).
 */
function imageUploadRequest(kind: "fresh" | "replay" | "mismatch" | "keyless") {
  return async ({ role, credentials, inject }: CellContext): Promise<Prepared> => {
    const body = { content_type: "image/jpeg", byte_size: 120000 };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/catalog-images",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, byte_size: 120001 },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's upload answered ${answer.body}`);
    }
    return { body, headers };
  };
}

/**
 * A decision on a library image by the cell's caller (S02; cat §4.1): an approval as representative,
 * its source planted for Studio's admin alone, under version 1 (`decided`: 2, `stale`: 7); `exact` on
 * the world's published family, which isn't a variant; after the admin's same key and body before
 * (`replay`); or with no key.
 */
function imageDecisionRequest(kind: "fresh" | "replay" | "exact" | "decided" | "stale" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const source = nameSentinel(`an approval's source (${kind})`, ["studio.admin"]);
    const body = {
      outcome: "approve",
      shows: kind === "exact" ? { kind: "exact", variant_id: w.entries.family } : { kind: "representative" },
      rights_basis: "licensed",
      source: source.name,
      alt_text: "Téléviseur, vu de face",
      identity_checked: true,
    };
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": kind === "stale" ? '"7"' : kind === "decided" ? '"2"' : '"1"' };
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/catalog-images/${w.images.deciding.replay}/decisions`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's decision answered ${answer.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [source] };
  };
}

/**
 * A revocation by the cell's caller (S02 / Photo retirée; cat §4.3), its reason planted for Studio's
 * admin alone, under version 2 (`unapproved`: 1, `stale`: 7); `replacement` naming the world's image
 * waiting for review, which isn't approved; after the admin's same key and body before (`replay`); or
 * with no key.
 */
function imageRevocationRequest(kind: "fresh" | "replay" | "replacement" | "unapproved" | "stale" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const reason = nameSentinel(`a revocation's reason (${kind})`, ["studio.admin"]);
    const body = {
      reason: reason.name,
      ...(kind === "replacement" ? { replacement_image_id: w.images.review } : {}),
    };
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": kind === "stale" ? '"7"' : kind === "unapproved" ? '"1"' : '"2"' };
    if (kind === "replay" && role === "studio.admin" && credentials) {
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/catalog-images/${w.images.revoking.replay}/revocations`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: body,
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's revocation answered ${answer.body}`);
    }
    return { body, headers: { ...headers, ...ifMatch }, sentinels: [reason] };
  };
}

/** A step: the world's admin previews archiving an entry; answers the preview's id. */
async function adminArchivePreview(context: CellContext, token: string, entryId: string): Promise<string> {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/catalog-archive-previews",
    headers: { authorization: `Bearer ${token}` },
    payload: { entry_id: entryId },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 200) throw new Error(`privacy: the admin's archive preview answered ${answer.body}`);
  return answer.json<Record<string, unknown>>()["preview_id"] as string;
}

/** A step: the world's admin archives from a preview with a reason, under a key. */
async function adminArchive(context: CellContext, token: string, previewId: string, reason: string, key: string) {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/catalog-archives",
    headers: { authorization: `Bearer ${token}`, "idempotency-key": key },
    payload: { preview_id: previewId, reason },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's archive answered ${answer.body}`);
}

/**
 * An archive (archiveCatalogEntry; S02) of a preview of the world's admin's, of a new published
 * family, with a planted reason, after the steps `kind` names: the same key and body archived before
 * (a replay), the same key with another reason, a draft of the family saved since (the preview
 * stale), another operator's preview, or no key. A reason is in the archive's answer, which Studio's
 * admin alone reads.
 */
function archiveRequest(kind: "fresh" | "replay" | "mismatch" | "stale" | "foreign" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const admin = await adminToken(context);
    const reasonOf = (label: string) => nameSentinel(label, ["studio.admin"]);
    const reason = reasonOf(`an archive's reason (${kind})`);
    const sentinels: Sentinel[] = [...admin.sentinels, reason];
    const key = randomUUID();
    let previewId: string;
    if (kind === "foreign") previewId = await w.foreignArchivePreview();
    else {
      const entry = await w.archivable();
      previewId = await adminArchivePreview(context, admin.token, entry);
      if (kind === "replay") await adminArchive(context, admin.token, previewId, reason.name, key);
      if (kind === "mismatch") {
        const first = reasonOf("the first archive's reason under the key");
        sentinels.push(first);
        await adminArchive(context, admin.token, previewId, first.name, key);
      }
      if (kind === "stale") {
        const saved = await context.inject({
          method: "PUT",
          url: `/v1/studio/catalog-entries/${entry}/draft`,
          headers: { authorization: `Bearer ${admin.token}`, "if-match": '"1"' },
          payload: { aliases: [random("alias")] },
          as: AS_ADMIN,
        });
        if (saved.statusCode !== 200) throw new Error(`privacy: the admin's save answered ${saved.body}`);
      }
    }
    return {
      body: { preview_id: previewId, reason: reason.name },
      ...(kind === "keyless" ? {} : { headers: { "idempotency-key": key } }),
      sentinels,
    };
  };
}

/**
 * Following a pack in Le Prix du Jour (followDailyPack; S02) by the cell's caller, under version 1 (`stale`:
 * 7), with a planted reason, which its answer gives Studio's admin alone; after the admin's same key and body
 * before (`replay`) or the same key with another reason (`mismatch`), each on its own pack; or with no key.
 */
function followRequest(kind: "fresh" | "replay" | "mismatch" | "stale" | "keyless") {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const reason = nameSentinel(`a follow's reason (${kind})`, ["studio.admin"]);
    const sentinels = [reason];
    const { key, headers } = keyed(kind === "keyless");
    const ifMatch = { "if-match": kind === "stale" ? '"7"' : '"1"' };
    if ((kind === "replay" || kind === "mismatch") && role === "studio.admin" && credentials) {
      const first = kind === "replay" ? reason : nameSentinel("the first follow's reason", ["studio.admin"]);
      sentinels.push(first);
      const answer = await inject({
        method: "POST",
        url: `/v1/studio/catalog-entries/${w.dailyPacks.following[kind]}/daily-follows`,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key, ...ifMatch },
        payload: { reason: first.name },
        as: AS_ADMIN,
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: the admin's follow answered ${answer.body}`);
    }
    return { body: { reason: reason.name }, headers: { ...headers, ...ifMatch }, sentinels };
  };
}

/** A step: the world's admin previews stopping a pack; answers the preview's id. */
async function adminStopPreview(context: CellContext, token: string, variantId: string): Promise<string> {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/daily-pack-stop-previews",
    headers: { authorization: `Bearer ${token}` },
    payload: { variant_id: variantId },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 200) throw new Error(`privacy: the admin's stop preview answered ${answer.body}`);
  return answer.json<Record<string, unknown>>()["preview_id"] as string;
}

/** A step: the world's admin stops a pack from a preview with a reason, under a key. */
async function adminStop(context: CellContext, token: string, previewId: string, reason: string, key: string) {
  const answer = await context.inject({
    method: "POST",
    url: "/v1/studio/daily-pack-stops",
    headers: { authorization: `Bearer ${token}`, "idempotency-key": key },
    payload: { preview_id: previewId, reason },
    as: AS_ADMIN,
  });
  if (answer.statusCode !== 201) throw new Error(`privacy: the admin's stop answered ${answer.body}`);
}

/**
 * Stopping a pack (stopDailyPack; S02; T72) from a preview of the world's admin's, of a pack they follow, with
 * a planted reason, after the steps `kind` names: stopped before with the same key and body (a replay), the
 * same key with another reason, stopped since from another preview (the preview stale), another operator's
 * preview, or no key.
 */
function stopRequest(kind: "fresh" | "replay" | "mismatch" | "stale" | "foreign" | "keyless") {
  return async (context: CellContext): Promise<Prepared> => {
    const w = planted(context.world);
    const admin = await adminToken(context);
    const reasonOf = (label: string) => nameSentinel(label, ["studio.admin"]);
    const reason = reasonOf(`a stop's reason (${kind})`);
    const sentinels: Sentinel[] = [...admin.sentinels, reason];
    const { key, headers } = keyed(kind === "keyless");
    let previewId: string;
    if (kind === "foreign") {
      const theirs = await w.dailyPacks.foreignStopPreview();
      sentinels.push(theirs.sentinel);
      previewId = theirs.preview;
    } else {
      const { variant, sentinel } = await w.dailyPacks.followed();
      sentinels.push(sentinel);
      previewId = await adminStopPreview(context, admin.token, variant);
      if (kind === "replay") await adminStop(context, admin.token, previewId, reason.name, key);
      if (kind === "mismatch" || kind === "stale") {
        const first = reasonOf(`the first stop's reason (${kind})`);
        sentinels.push(first);
        const from = kind === "stale" ? await adminStopPreview(context, admin.token, variant) : previewId;
        await adminStop(context, admin.token, from, first.name, kind === "stale" ? randomUUID() : key);
      }
    }
    return { body: { preview_id: previewId, reason: reason.name }, headers, sentinels };
  };
}

/** Who reads a case the owning buyer opened, its statement and the words to them (B30, S04; spec §17). */
const CASE_READERS: readonly Role[] = ["buyer.owner", "studio.support", "studio.admin"];

/** Who reads Studio's own words on a case, its notes and reasons, and a case Studio opened (S04; T9). */
const CASE_OPERATORS: readonly Role[] = ["studio.support", "studio.admin"];

/** A case of the world's (`Cases`), or `held`, the pickup problem createSupportCase's row opened (`MADE`). */
function caseAt(which: CaseOf | "held") {
  return (world: World) => {
    if (which !== "held") return { case_id: planted(world).cases[which] };
    if (MADE.held === undefined) throw new Error("privacy: createSupportCase's row opened no case before this row");
    return { case_id: MADE.held };
  };
}

/**
 * A case the cell's caller opens (createSupportCase; B30; spec §14, §17), its statement planted for its caller
 * and Studio's support and admin, as `kind` names it: without a key; a deletion request naming the owning
 * buyer's `counter` reservation (a kind and a subject that don't go together); a pickup problem there with the
 * owning buyer's photo not yet checked; an account case with `open`'s photo, attached there; a pickup problem
 * at the `handed` reservation, collected by redeemPurchase's rows; at an unknown reservation; an account case
 * with an upload nobody has; or a pickup
 * problem at `counter`, for the owning buyer opened just before with the same key and body (its photo
 * `spare`), so the cell's is its replay, the case kept for the rows after (`MADE`), or the same again with
 * another key.
 */
function caseRequest(
  kind: "keyless" | "misfit" | "pending" | "attached" | "handed" | "unknown" | "nowhere" | "replay" | "again",
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const statement = nameSentinel(`the statement ${role} writes opening a case (${kind})`, [role, ...CASE_OPERATORS]);
    const reservation = (id: string) => ({ type: "reservation", id });
    const counter = reservation(w.requests.reservations.counter);
    const bodies: Readonly<Record<typeof kind, Readonly<Record<string, unknown>>>> = {
      keyless: { kind: "pickup_problem", subject: counter },
      misfit: { kind: "deletion_request", subject: counter },
      pending: { kind: "pickup_problem", subject: counter, photo_upload_ids: [w.cases.pending] },
      attached: { kind: "other", photo_upload_ids: [w.cases.attached] },
      handed: { kind: "pickup_problem", subject: reservation(w.requests.reservations.handed) },
      unknown: { kind: "pickup_problem", subject: reservation(unknownId("rsv")) },
      nowhere: { kind: "other", photo_upload_ids: [unknownId("upl")] },
      replay: { kind: "pickup_problem", subject: counter, photo_upload_ids: [w.cases.spare] },
      again: { kind: "pickup_problem", subject: counter },
    };
    const body = { ...bodies[kind], statement: statement.name };
    const { key, headers } = keyed(kind === "keyless");
    if (kind === "replay" && credentials && role === "buyer.owner") {
      const first = await inject({
        method: "POST",
        url: "/v1/support-cases",
        payload: body,
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
      });
      if (first.statusCode !== 201) throw new Error(`privacy: the buyer's first case answered ${first.body}`);
      MADE.held = first.json<{ id: string }>().id;
    }
    return { body, headers, sentinels: [statement] };
  };
}

/**
 * What the cell's caller adds to a case (addSupportCaseMessage; B30), as `kind` names it: a text, planted for
 * the case's readers; the owning buyer's photo not yet checked; or a text without a key.
 */
function caseAddition(which: CaseOf | "following", kind: "text" | "pending" | "keyless") {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const text = nameSentinel(`what ${role} adds to the ${which} case (${kind})`, CASE_READERS);
    const { headers } = keyed(kind === "keyless");
    if (kind === "pending") {
      return Promise.resolve({ body: { photo_upload_ids: [planted(world).cases.pending] }, headers });
    }
    return Promise.resolve({ body: { text: text.name }, headers, sentinels: [text] });
  };
}

/** An appeal of a case by the cell's caller (appealSupportCase; B30), its statement for the case's readers. */
function caseAppeal(kind: "fresh" | "keyless") {
  return ({ role }: CellContext): Promise<Prepared> => {
    const statement = nameSentinel(`the appeal ${role} writes (${kind})`, CASE_READERS);
    const { headers } = keyed(kind === "keyless");
    return Promise.resolve({ body: { statement: statement.name }, headers, sentinels: [statement] });
  };
}

/**
 * A step on a case by the cell's Studio caller (updateStudioSupportCase; S04; spec §17, §19), as `action`
 * names it: take it; an internal note, Studio's alone (T9); or words to its buyer, the case's readers' (on a
 * case Studio opened, which has no buyer to tell, refused, so Studio's alone too); at the case's version now,
 * read for each cell, unless `kind` says: one it hasn't reached, no If-Match, or no key.
 */
function caseStep(
  which: CaseOf | "held",
  action: "take" | "note" | "message",
  kind: "current" | "stale" | "unmatched" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).caseVersion(caseAt(which)(world).case_id);
    const readers = action === "message" && which !== "studio" ? CASE_READERS : CASE_OPERATORS;
    const words = nameSentinel(`the ${action} ${role} writes on the ${which} case (${kind})`, readers);
    const body = action === "take" ? { action } : { action, text: words.name };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return {
      body,
      headers: { ...keyed(kind === "keyless").headers, ...ifMatch },
      sentinels: action === "take" ? [] : [words],
    };
  };
}

/**
 * A decision on a case by the cell's caller (resolveStudioSupportCase; S04; FQ71 to FQ73), its words to the
 * buyer planted for the case's readers (Studio's alone on a case whose buyer never reads it, or that has none)
 * and its reason for Studio's alone, as `decision` names it: resolve it
 * closed, or with the hold lifted; or answer its appeal; at the case's version now, read for each cell, unless
 * `kind` says: one it hasn't reached, or no key.
 */
function caseDecision(
  which: CaseOf | "held" | "following",
  decision: "closed" | "hold_lifted" | "answer_appeal",
  kind: "current" | "stale" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const its = which === "following" ? moneyCaseAt(which) : caseAt(which);
    const version = await planted(world).caseVersion(its(world).case_id);
    const label = `${role} deciding the ${which} case (${decision}, ${kind})`;
    const message = nameSentinel(
      `the words to the buyer by ${label}`,
      which === "studio" || which === "following" ? CASE_OPERATORS : CASE_READERS,
    );
    const reason = nameSentinel(`the reason given by ${label}`, CASE_OPERATORS);
    const words = { message: message.name, reason: reason.name };
    const body =
      decision === "answer_appeal"
        ? { action: decision, ...words }
        : { action: "resolve", outcome: decision, ...words };
    return {
      body,
      headers: {
        ...keyed(kind === "keyless").headers,
        "if-match": kind === "stale" ? another(version) : current(version),
      },
      sentinels: [message, reason],
    };
  };
}

/** A case about a sale of the world's (`moneyCases`), for Studio's path. */
const moneyCaseAt = (which: MoneyCaseOf) => (world: World) => ({ case_id: planted(world).moneyCases[which].id });
/** The branch whose money or cases are asked for (M18, M19): the first, the merchant's second, or the shop's that's paid. */
type BranchAt = "first" | "second" | "paid" | "unknown";
const branchCasesAt =
  (at: BranchAt) =>
  (world: World): { branch_id: string } => {
    const { shops, payouts } = planted(world);
    const { branch: first, otherBranch: second } = shops;
    return { branch_id: { first, second, paid: payouts.received.branch, unknown: unknownId("brn") }[at] };
  };
/** The shop's side of one, or one that isn't there, at the first branch or asked for elsewhere (M19). */
const branchCaseAt =
  (which: MoneyCaseOf | "unknown", at: BranchAt = "first") =>
  (world: World) => ({
    ...branchCasesAt(at)(world),
    case_id: which === "unknown" ? unknownId("bca") : planted(world).moneyCases[which].side,
  });
/** The case about what a shop owes, by its own id: no side of a shop's has it, which reads that in the one decided. */
const followingAt = (world: World) => ({
  ...branchCasesAt("paid")(world),
  case_id: planted(world).moneyCases.following.id,
});
/**
 * For the first branch's owner and manager; to its finance, `finance`: a case that isn't about a payout is missing (T7);
 * its counter FORBIDDEN; anyone else NOT_FOUND.
 */
const branchCaseCells = (allowed: Cell, finance: Cell = NOT_FOUND_PRO) =>
  shopCells({
    "staff.owner": allowed,
    "staff.manager": allowed,
    "staff.finance": finance,
    "seller.eligible_branch": FORBIDDEN_PRO,
    "cashier.branch": FORBIDDEN_PRO,
  });
/** Words in a case about a sale: Studio's three roles read them, with whoever else `readers` names. */
const caseWords = (label: string, roles: readonly Role[], ...readers: readonly Reading[]) => ({
  ...nameSentinel(label, roles),
  alsoTo: [...readers, ONE_MONEY_CASE],
});
/** What the cell's caller reports of a payment of the owning buyer's, or of one nobody made (createSupportCase; B28). */
function paymentReport(which: "paid" | "waiting" | "unknown") {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const statement = caseWords(`the statement ${role} writes about a payment (${which})`, [role]);
    const id = which === "unknown" ? unknownId("pay") : planted(world).payments[which].id;
    return Promise.resolve({
      body: { kind: "payment_problem", payment: { payment_id: id, problem: "other" }, statement: statement.name },
      headers: keyed(false).headers,
      sentinels: [statement],
    });
  };
}
/** A payout of the shop that's paid, or one that isn't there, or isn't from that branch, for the path (M18). */
const branchPayoutAt =
  (which: PayoutOf | "unknown", at: BranchAt = "paid") =>
  (world: World) => ({ ...branchCasesAt(at)(world), ...payoutAt(which)(world) });
/** The shop's own case about a payout the cell's caller opens (createBranchCase; M19). */
function payoutsCase(which: PayoutOf | "unknown") {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const statement = caseWords(`the statement ${role} writes for the shop (${which})`, [], PAYOUT_CASES);
    const about = { type: "payout", ...payoutAt(which)(world) };
    return Promise.resolve({
      body: { about, statement: statement.name },
      headers: keyed(false).headers,
      sentinels: [statement],
    });
  };
}
/** The shop's own case the cell's caller opens (createBranchCase; M19): about a sale or a restriction. */
function shopsCase(which: "sold" | "paid" | "restriction", keyless = false) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const statement = caseWords(`the statement ${role} writes for the shop (${which})`, [], SHOP_CASES);
    const about =
      which === "restriction" ? { type: which } : { type: "sale", sale_id: await planted(world).saleOf(which) };
    return { body: { about, statement: statement.name }, headers: keyed(keyless).headers, sentinels: [statement] };
  };
}
/** What the cell's caller answers for the shop (addBranchCaseMessage; M19). */
function shopsAnswer(keyless = false) {
  return ({ role }: CellContext): Promise<Prepared> => {
    const text = caseWords(`what ${role} answers for the shop`, [], SHOP_CASES);
    return Promise.resolve({ body: { text: text.name }, headers: keyed(keyless).headers, sentinels: [text] });
  };
}
/**
 * A step of the cell's Studio caller on a case about a sale, or on `reviewed`, which isn't (S07): an internal note; words
 * to the buyer a shop's own case doesn't have; words to its shop; or a date for its buyer. At the case's version now, unless
 * `kind` says.
 */
function moneyCaseStep(
  which: MoneyCaseOf | "reviewed",
  step: "note" | "words to nobody" | "shop" | "news",
  kind: "current" | "stale" | "unmatched" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.caseVersion(which === "reviewed" ? w.cases.reviewed : w.moneyCases[which].id);
    const read = step === "shop" && which !== "reviewed" ? [SHOP_CASES] : [];
    const words = caseWords(`the ${step} ${role} writes on the ${which} case (${kind})`, [], ...read);
    const bodies = {
      note: { action: "note", text: words.name },
      "words to nobody": { action: "message", text: words.name },
      shop: { text: words.name, question: false },
      news: { next_news_at: new Date(Date.now() + 2 * 86_400_000).toISOString() },
    };
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return {
      body: bodies[step],
      headers: { ...keyed(kind === "keyless").headers, ...ifMatch },
      sentinels: step === "news" ? [] : [words],
    };
  };
}

/**
 * What the cell's Studio caller decides about a case with a shop's money (decideStudioCase; S07; FQ128): given back, as the
 * world's admin previewed it now, or, for one decided already or whose decision waits, as it was. Its words are the buyer's
 * or the shop's to read, each its own, and its reason Studio's alone (T9). At the case's version now, unless `kind` says.
 */
function shopsMoney(which: MoneyCaseOf, kind: "current" | "stale" | "unmatched" | "keyless" = "current") {
  return async (context: CellContext): Promise<Prepared> => {
    const { world, role } = context;
    const w = planted(world);
    const { id } = w.moneyCases[which];
    const admin = await adminToken(context);
    const preview = await context.inject({
      method: "POST",
      url: `/v1/studio/support-cases/${id}/decision-previews`,
      headers: { authorization: `Bearer ${admin.token}` },
      as: AS_ADMIN,
    });
    const previewed = preview.json<Record<string, unknown>>()["preview_id"] ?? (await w.decidedBy(id));
    const label = `${role} deciding the ${which} case (${kind})`;
    const toBuyer = caseWords(`the words to the buyer by ${label}`, [], OWNER_CASES);
    const toShop = caseWords(`the words to the shop by ${label}`, [], SHOP_CASES);
    const reason = caseWords(`the reason of ${label}`, []);
    const version = await w.caseVersion(id);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return {
      body: {
        ...{ preview_id: previewed, decision: "given_back" },
        ...{ message: toBuyer.name, shop_message: toShop.name, reason: reason.name },
      },
      headers: { ...keyed(kind === "keyless").headers, ...ifMatch },
      sentinels: [...admin.sentinels, toBuyer, toShop, reason],
    };
  };
}
/** The cell's caller's proof to upload (createStudioProofUpload; S07; T54), `replay` and `mismatch` after their own first. */
function proofUploadRequest(kind: "fresh" | "replay" | "mismatch" | "keyless") {
  return async ({ role, credentials, inject }: CellContext): Promise<Prepared> => {
    const body = { content_type: "application/pdf", byte_size: 120000 };
    const { key, headers } = keyed(kind === "keyless");
    if ((kind === "replay" || kind === "mismatch") && role.startsWith("studio.") && credentials) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/proof-uploads",
        headers: { authorization: `Bearer ${credentials.access}`, "idempotency-key": key },
        payload: kind === "replay" ? body : { ...body, byte_size: 120001 },
        as: { role, audience: "studio" },
      });
      if (answer.statusCode !== 201) throw new Error(`privacy: ${role}'s upload answered ${answer.body}`);
    }
    return { body, headers };
  };
}
/**
 * What the cell's Studio caller attaches to a case (addStudioCaseProofs; S07): a proof of their own, `ready`, the `other`
 * that is too, or `waiting`
 * for its check, with a note, Studio's alone. At the case's version now, unless `kind` says.
 */
function caseProofs(
  which: MoneyCaseOf | "reviewed",
  proof: "ready" | "other" | "waiting" = "ready",
  kind: "current" | "stale" | "unmatched" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.caseVersion(which === "reviewed" ? w.cases.reviewed : w.moneyCases[which].id);
    const note = caseWords(`the note ${role} writes with ${proof} proof on the ${which} case (${kind})`, []);
    const me = role === "studio.support" || role === "studio.admin" ? role : "studio.finance";
    const id = w.proofs[proof === "ready" ? "spare" : proof][me];
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return {
      body: { proof_upload_ids: [id], note: note.name },
      headers: { ...keyed(kind === "keyless").headers, ...ifMatch },
      sentinels: [note],
    };
  };
}
/** « Contester cette décision » by the cell's caller, for the shop (appealBranchCase; M19). */
function shopsAppeal(keyless = false) {
  return ({ role }: CellContext): Promise<Prepared> => {
    const statement = caseWords(`the appeal ${role} writes for the shop`, [], SHOP_CASES);
    return Promise.resolve({
      body: { statement: statement.name },
      headers: keyed(keyless).headers,
      sentinels: [statement],
    });
  };
}
/** What the cell's Studio caller answers the shop that contested (answerStudioShopAppeal; S07), and why, Studio's alone. */
function shopsAppealAnswer(which: MoneyCaseOf, kind: "current" | "stale" | "unmatched" | "keyless" = "current") {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.caseVersion(w.moneyCases[which].id);
    const label = `${role} answering the shop's appeal on the ${which} case (${kind})`;
    const message = caseWords(`the words to the shop by ${label}`, [], SHOP_CASES);
    const reason = caseWords(`the reason of ${label}`, []);
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return {
      body: { message: message.name, reason: reason.name },
      headers: { ...keyed(kind === "keyless").headers, ...ifMatch },
      sentinels: [message, reason],
    };
  };
}

/**
 * The cells of an operation through an access to an account (S04; ADR-058; T7): the operator whose access it
 * is answers `cell`; the other operator NOT_FOUND, exactly as for an access that isn't there; finance
 * FORBIDDEN before anything is looked up.
 */
function accessCells(own: "support" | "admin", cell: Cell): Record<ActiveRole, Cell> {
  const other = studio(404, "NOT_FOUND");
  return studioCells({
    admin: own === "admin" ? cell : other,
    support: own === "support" ? cell : other,
    finance: FORBIDDEN_STUDIO,
  });
}

/** An access to the owning buyer's account (`Accounts`), or one that was never opened. */
function accessAt(which: "support" | "admin" | "ended" | "closed" | "unknown") {
  return (world: World) => ({
    access_id: which === "unknown" ? unknownId("acs") : planted(world).accounts.accesses[which],
  });
}

/**
 * A search by the cell's Studio caller (searchStudioAccounts; S04; T13), in its body, as `by` names it: the
 * owning buyer's number's last six digits; its account's reference; the `access` case's; its counter
 * purchase's; a reference nothing has; or three digits, too few.
 */
function accountSearch(by: "digits" | "account" | "case" | "purchase" | "unknown" | "short") {
  return ({ world }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const references = {
      account: w.accounts.reference,
      case: w.accounts.caseReference,
      purchase: w.requests.purchases.counter.reference,
      unknown: referenceSentinel("a reference nothing has", []).reference,
    };
    const body =
      by === "digits" || by === "short"
        ? { by: "phone_digits", digits: by === "short" ? w.accounts.digits.slice(-3) : w.accounts.digits }
        : { by: "reference", reference: references[by] };
    return Promise.resolve({ body });
  };
}

/**
 * A case the cell's Studio caller opens for an account (createStudioSupportCase; S04), its statement for
 * Studio's support and admin alone, as `kind` names it: for the owning buyer's account; for one that isn't
 * there; for the caller's own, a Studio caller's (ADR-058); or without a key.
 */
function studioCaseRequest(kind: "fresh" | "unknown" | "own" | "keyless") {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const statement = nameSentinel(`the statement ${role} records opening a case for an account (${kind})`, [
      ...CASE_OPERATORS,
    ]);
    const { ids } = planted(world);
    const account =
      kind === "unknown"
        ? unknownId("usr")
        : kind === "own" && role.startsWith("studio.")
          ? ids.studio[role as keyof typeof ids.studio]
          : ids.owner;
    return Promise.resolve({
      body: { account_id: account, kind: "account_recovery", statement: statement.name },
      headers: keyed(kind === "keyless").headers,
      sentinels: [statement],
    });
  };
}

/**
 * An access the cell's Studio caller opens (openStudioAccount; S04; T13), its reason for Studio's support and
 * admin (it's in its case's history), as `kind` names it: the owning buyer's account through the `access`
 * case; the other buyer's through it, not theirs; the owning buyer's through the `answered` case, resolved;
 * an account that isn't there; or without a key.
 */
function accessRequest(kind: "fresh" | "other" | "resolved" | "unknown" | "keyless") {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const reason = nameSentinel(`the reason ${role} gives opening an account (${kind})`, [...CASE_OPERATORS]);
    const account = kind === "other" ? w.ids.other : kind === "unknown" ? unknownId("usr") : w.ids.owner;
    return Promise.resolve({
      body: {
        account_id: account,
        case_id: kind === "resolved" ? w.cases.answered : w.cases.access,
        reason: reason.name,
      },
      headers: keyed(kind === "keyless").headers,
      sentinels: [reason],
    });
  };
}

/**
 * What the cell's Studio caller does through an access (S04; spec §32): revoke the account's sessions, or
 * record a recovery or a deletion request (`act`), with a reason for Studio's support and admin (it's in the
 * case's history); with a key unless `keyless`.
 */
function accountAction(act: "revoke" | "recovery" | "deletion", keyless = false) {
  return ({ role }: CellContext): Promise<Prepared> => {
    const reason = nameSentinel(`the reason ${role} gives (${act}${keyless ? ", keyless" : ""})`, [...CASE_OPERATORS]);
    return Promise.resolve({
      body: act === "revoke" ? { reason: reason.name } : { kind: act, reason: reason.name },
      headers: keyed(keyless).headers,
      sentinels: [reason],
    });
  };
}

/** A report of the world's in S04 (`Requests["reports"]`): a review's or a thread message's, for the path. */
function reportAt(of: "reviews" | "messages", which: "open" | "decided") {
  return (world: World) => ({ report_id: planted(world).requests.reports[of][which] });
}

/**
 * Studio's decision on a report by the cell's caller (decideStudioReviewReport, decideStudioMessageReport; S04;
 * spec §19, §20): `outcome`, with a reason Studio's support and admin read in S04's reports alone (`readers`; T13), with
 * a key unless `keyless`. And on a shop's words (decideStudioDetailsReport).
 */
function moderating(outcome: "kept" | "hidden", keyless = false, readers = STUDIO_MODERATION) {
  return ({ role }: CellContext): Promise<Prepared> => {
    const reason = {
      ...nameSentinel(`the reason ${role} gives deciding a report (${outcome}${keyless ? ", keyless" : ""})`, []),
      alsoTo: readers,
    };
    return Promise.resolve({
      body: { outcome, reason: reason.name },
      headers: keyed(keyless).headers,
      sentinels: [reason],
    });
  };
}

/** A price drawn to be checked, of the world's (`PlantedWorld["checks"]`), or an unknown one, for the path. */
const checkAt = (which: "open" | "closed" | "done" | "unknown") => (world: World) => ({
  check_id: which === "unknown" ? unknownId("pck") : planted(world).checks[which],
});
/**
 * What a check found, recorded by the cell's caller (recordStudioPriceCheck; S05; FQ120), with a note for Studio alone
 * (T9), under a key unless `keyless`.
 */
function finding(outcome: "honoured" | "different_amount", keyless = false) {
  return ({ role }: CellContext): Promise<Prepared> => {
    const label = `the note ${role} gives recording a check (${outcome}${keyless ? ", keyless" : ""})`;
    const note = { ...nameSentinel(label, []), alsoTo: PRICE_CHECK };
    return Promise.resolve({
      body: { outcome, note: note.name },
      headers: keyed(keyless).headers,
      sentinels: [note],
    });
  };
}

/** A price cut by more than half, of the world's (`PlantedWorld["lowered"]`), or an unknown one, for the path. */
const dropAt = (which: "held" | "shown" | "unknown") => (world: World) => ({
  price_id: which === "unknown" ? unknownId("prc") : planted(world).lowered[which],
});
/** What showing a price drop takes (showStudioPriceDrop): its version, under a key unless `keyless`. */
const showing =
  (version: number | undefined, keyless = false) =>
  (): Promise<Prepared> =>
    Promise.resolve({
      headers: {
        ...keyed(keyless).headers,
        ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }),
      },
    });

/** A report of a reported request of S05's (`Requests["flagged"]`), and its request, for the path. */
const flaggedAt = (which: "flagged" | "dismissed" | "removed" | "editing") => intentAt(which);

/** A body naming a request of the world's (previewStudioIntentRemoval), or an unknown one. */
function previewOf(which: keyof Requests["intents"] | "unknown") {
  return ({ world }: CellContext): Promise<Prepared> =>
    Promise.resolve({
      body: { intent_id: which === "unknown" ? unknownId("int") : planted(world).requests.intents[which] },
    });
}

/** A reason an admin gives deciding a reported request: Studio's support and admin's, in the decision alone (T13). */
function s05Reason(label: string): Sentinel & { name: string } {
  return { ...nameSentinel(label, []), alsoTo: inS05("dismissStudioIntentReports", "removeStudioIntent") };
}

/**
 * A dismissal of a reported request's open reports (dismissStudioIntentReports; S05) by the cell's caller,
 * naming `report`'s report of `Requests["flagged"]`, with a reason, under a key unless `keyless`.
 */
function dismissing(report: "flagged" | "dismissed" | "removed", keyless = false) {
  return ({ world, role }: CellContext): Promise<Prepared> => {
    const reason = s05Reason(`the reason ${role} gives dismissing ${report}'s reports${keyless ? " (keyless)" : ""}`);
    return Promise.resolve({
      body: { report_ids: [planted(world).requests.flagged.reports[report]], reason: reason.name },
      headers: keyed(keyless).headers,
      sentinels: [reason],
    });
  };
}

/**
 * A removal (removeStudioIntent; S05) by the cell's caller, with a reason, under a key unless `keyless`: of the
 * caller's own fresh preview of `flagged` (made first, by a support or admin caller; anyone else sends an
 * unknown one), of an unknown preview, or of one the world planted (`Requests["flagged"]["previews"]`).
 */
function removing(preview: "own" | "unknown" | "other" | "stale" | "expired", keyless = false) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const w = planted(world).requests;
    const reason = s05Reason(`the reason ${role} gives removing a request (${preview}${keyless ? ", keyless" : ""})`);
    let previewId = unknownId("prv");
    if (preview === "other" || preview === "stale" || preview === "expired") previewId = w.flagged.previews[preview];
    if (preview === "own" && credentials && (role === "studio.admin" || role === "studio.support")) {
      const answer = await inject({
        method: "POST",
        url: "/v1/studio/intent-removal-previews",
        headers: { authorization: `Bearer ${credentials.access}` },
        payload: { intent_id: w.intents.flagged },
        as: { role, audience: "studio" },
      });
      if (answer.statusCode !== 200) throw new Error(`privacy: ${role}'s removal preview answered ${answer.body}`);
      previewId = answer.json<Record<string, unknown>>()["preview_id"] as string;
    }
    return {
      body: { preview_id: previewId, reason: reason.name },
      headers: keyed(keyless).headers,
      sentinels: [reason],
    };
  };
}

/** A payment of the world's, or one that never was, for the path (B28, S09). */
const paymentAt = (which: PaymentOf | "unknown") => (world: World) => ({
  payment_id: which === "unknown" ? unknownId("pay") : planted(world).payments[which].id,
});
/** The cells of finance's and administration's: support FORBIDDEN before anything is looked up. */
/** The payments S09 reads one by one: but `sold`, like `others`. */
const PAYMENTS_READ = [
  ...(["paid", "second", "waiting", "wrong", "reversed", "others", "unasked"] as const),
  ...(["returned", "judged", "agreed", "lost", "undone", "paidOut", "recorded"] as const),
];
const FINANCE_CELLS = (cell: Cell) => studioCells({ admin: cell, finance: cell, support: FORBIDDEN_STUDIO });
/** A search of S09's, by a whole reference: a planted payment's, its order's, its buyer's account's or the partner's. */
function paymentSearch(by: "payment" | "order" | "account" | "partner" | "unasked" | "unknown" | "short") {
  return ({ world }: CellContext): Promise<Prepared> => {
    const { payments, accounts } = planted(world);
    const references = {
      payment: payments.paid.reference,
      order: payments.paid.order,
      account: accounts.reference,
      partner: payments.second.theirs,
      unasked: payments.unasked.theirs,
      unknown: referenceSentinel("a reference nothing has", []).reference,
      short: "",
    };
    return Promise.resolve({ body: { reference: references[by] } });
  };
}

/** A refund of the world's, or one that never was, for the path (S10). */
const refundAt = (which: RefundOf | "unknown") => (world: World) => ({
  refund_id: which === "unknown" ? unknownId("rfd") : planted(world).refunds[which].id,
});
/** What an operator says of a refund, in its own page's history alone. */
const s10Words = (label: string) => ({ ...nameSentinel(label, []), alsoTo: ONE_REFUND });
/** A question to the partner about a refund, with the caller's reason. */
function askingAgain({ role }: CellContext): Promise<Prepared> {
  const reason = s10Words(`the reason ${role} gives asking about a refund`);
  return Promise.resolve({ body: { reason: reason.name }, sentinels: [reason] });
}
/** « Suivre », by the cell's caller, of the refund `which` as they saw it last, or before, or without saying. */
function following(which: RefundOf | "unknown", kind: "fresh" | "stale" | "unmatched" | "too late" = "fresh") {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).refundVersion(refundAt(which)(world).refund_id);
    const note = s10Words(`what ${role} notes following a refund (${kind})`);
    const days = kind === "too late" ? 31 : 2;
    return {
      body: { next_check_at: new Date(Date.now() + days * 86_400_000).toISOString(), note: note.name },
      headers: kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) },
      sentinels: [note],
    };
  };
}
/** « Relancer le remboursement », of the refund `which` as it is now to `sees`, and as it was before to anyone else. */
function relaunching(which: RefundOf | "unknown", sees: "everyone" | ActiveRole = "everyone", keyless = false) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).refundVersion(refundAt(which)(world).refund_id);
    const reason = s10Words(`the reason ${role} gives making a refund again`);
    const saw = sees === "everyone" || sees === role ? current(version) : another(version);
    return {
      body: { reason: reason.name },
      headers: { ...keyed(keyless).headers, "if-match": saw },
      sentinels: [reason],
    };
  };
}

/** A payout of the world's, or one that never was, for the path (S11). */
const payoutAt = (which: PayoutOf | "unknown") => (world: World) => ({
  payout_id: which === "unknown" ? unknownId("pyo") : planted(world).payouts[which].id,
});
/** A question to the partner about a payout, with the caller's reason, in its history alone. */
function askingOfPayout({ role }: CellContext): Promise<Prepared> {
  const reason = nameSentinel(`the reason ${role} gives asking about a payout`, []);
  return Promise.resolve({ body: { reason: reason.name }, sentinels: [{ ...reason, alsoTo: ONE_PAYOUT }] });
}
/** A difference with the partner, or one that never was, for the path (S12). */
const differenceAt = (which: DifferenceOf | "unknown") => (world: World) => ({
  difference_id: which === "unknown" ? unknownId("dif") : planted(world).differences[which],
});
/** Words of the cell's caller, which only finance and administration read, in that difference's history. */
const s12Words = (label: string) => ({ ...nameSentinel(label, []), alsoTo: ONE_DIFFERENCE });
/** A question to the partner about a difference, with the caller's reason. */
function askingOfDifference({ role }: CellContext): Promise<Prepared> {
  const reason = s12Words(`the reason ${role} gives asking about a difference`);
  return Promise.resolve({ body: { reason: reason.name }, sentinels: [reason] });
}
/** « Suivre » a difference, at its version now unless `kind` says, for a day or, `too late`, past what's allowed. */
function followingDifference(
  which: DifferenceOf | "unknown",
  kind: "current" | "stale" | "unmatched" | "too late" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).differenceVersion(differenceAt(which)(world).difference_id);
    const note = s12Words(`the note ${role} writes following a difference (${kind})`);
    const next = new Date(Date.now() + (kind === "too late" ? 31 : 1) * 24 * 3_600_000).toISOString();
    return {
      body: { next_check_at: next, note: note.name },
      headers: kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) },
      sentinels: [note],
    };
  };
}
/** The cell's caller's own file on a difference, or the one still `waiting` for its check, with a note. */
function differenceProofs(
  which: DifferenceOf | "unknown",
  proof: "differences" | "waiting" = "differences",
  kind: "current" | "stale" | "unmatched" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.differenceVersion(differenceAt(which)(world).difference_id);
    const note = s12Words(`the note ${role} writes with ${proof} proof on a difference (${kind})`);
    const me = role === "studio.support" || role === "studio.admin" ? role : "studio.finance";
    const ifMatch = kind === "unmatched" ? {} : { "if-match": kind === "stale" ? another(version) : current(version) };
    return {
      body: { proof_upload_ids: [w.proofs[proof][me]], note: note.name },
      headers: { ...keyed(kind === "keyless").headers, ...ifMatch },
      sentinels: [note],
    };
  };
}
/** « Rendre cet argent », as the difference reads now, or as only `sees` saw it, with the caller's reason. */
function givingBack(which: DifferenceOf | "unknown", sees: "everyone" | ActiveRole = "everyone", keyless = false) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).differenceVersion(differenceAt(which)(world).difference_id);
    const reason = s12Words(`the reason ${role} gives giving back the money of a difference`);
    // One still asked about can't go back; an earlier row's question had no answer here.
    if (which === "wrong") await planted(world).recordAnswers("wrong");
    const saw = sees === "everyone" || sees === role ? current(version) : another(version);
    return {
      body: { reason: reason.name },
      headers: { ...keyed(keyless).headers, "if-match": saw },
      sentinels: [reason],
    };
  };
}
/** « Proposer un ajustement » of a difference, as it reads now or as it was before, with the caller's reason. */
function correcting(
  which: DifferenceOf | "unknown",
  correction: string,
  kind: "current" | "stale" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).differenceVersion(differenceAt(which)(world).difference_id);
    const reason = nameSentinel(
      `the reason ${role} gives proposing a correction (${which}, ${correction}, ${kind})`,
      [],
    );
    return {
      body: { kind: correction, reason: reason.name },
      headers: {
        ...keyed(kind === "keyless").headers,
        "if-match": kind === "stale" ? another(version) : current(version),
      },
      sentinels: [{ ...reason, alsoTo: ONE_DIFFERENCE }],
    };
  };
}
/** Who bears a payment the partner took back, proposed on its case as it reads now or before, with what its shop will read. */
function bearing(
  which: MoneyCaseOf | "reviewed",
  kind: "shop_bears" | "loss",
  at: "current" | "stale" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const version = await w.caseVersion(which === "reviewed" ? w.cases.reviewed : w.moneyCases[which].id);
    const words = (what: string) =>
      nameSentinel(`${what} ${role} writes proposing who bears a payment (${which}, ${kind}, ${at})`, []);
    const [reason, message] = [words("the reason"), words("the words to the shop")];
    return {
      body: { kind, reason: reason.name, shop_message: message.name },
      headers: { ...keyed(at === "keyless").headers, "if-match": at === "stale" ? another(version) : current(version) },
      // Its shop reads nothing of it before another person approves it.
      sentinels: [reason, message].map((each) => ({ ...each, alsoTo: CASE_CORRECTIONS })),
    };
  };
}
/** A correction of one, or one that never was, for the path (S12). */
const correctionAt = (which: CorrectionOf | "unknown") => (world: World) => ({
  correction_id: which === "unknown" ? unknownId("cor") : planted(world).corrections[which],
});
/** « Approuver » or « Refuser » it, as it reads now or as it was before, with the caller's note. */
function decidingCorrection(
  which: CorrectionOf | "unknown",
  decision: "approve" | "refuse",
  kind: "current" | "stale" | "keyless" = "current",
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const version = await planted(world).correctionVersion(correctionAt(which)(world).correction_id);
    const note = nameSentinel(`the note ${role} writes to ${decision} a correction (${which}, ${kind})`, []);
    return {
      body: { decision, note: note.name },
      headers: {
        ...keyed(kind === "keyless").headers,
        "if-match": kind === "stale" ? another(version) : current(version),
      },
      sentinels: [{ ...note, alsoTo: [which === "onCase" ? CASE_CORRECTIONS : ONE_DIFFERENCE, CORRECTIONS] }],
    };
  };
}
/** The payouts to read once more before they leave. */
const toSend =
  (...which: readonly (PayoutOf | "unknown")[]) =>
  ({ world }: CellContext): Promise<Prepared> =>
    Promise.resolve({ body: { payout_ids: which.map((each) => payoutAt(each)(world).payout_id) } });
/** A sending of what `previews`'s own preview named: the caller's, or the other operator's. */
function sending(
  which: (role: "studio.finance" | "studio.admin") => PayoutOf,
  { previews = "own", keyless = false }: { previews?: "own" | "other" | "unknown"; keyless?: boolean } = {},
) {
  return async ({ world, role, credentials, inject }: CellContext): Promise<Prepared> => {
    const { headers } = keyed(keyless);
    if ((role !== "studio.finance" && role !== "studio.admin") || previews === "unknown")
      return { body: { preview_id: unknownId("psp") }, headers };
    const others = role === "studio.finance" ? "studio.admin" : "studio.finance";
    const by = previews === "own" ? credentials : await world.session(others);
    const answer = await inject({
      method: "POST",
      url: "/v1/studio/payout-sending-previews",
      headers: { authorization: `Bearer ${by?.access ?? ""}` },
      payload: { payout_ids: [payoutAt(which(role))(world).payout_id] },
      as: { role: previews === "own" ? role : others, audience: "studio" },
    });
    if (answer.statusCode !== 200) throw new Error(`privacy: ${role}'s payout preview answered ${answer.body}`);
    return { body: { preview_id: answer.json<Record<string, unknown>>()["preview_id"] }, headers };
  };
}

/** The key the matrix's payment partner signs its messages with (./matrix-part.ts), made for the run. */
export const PARTNER_KEY = randomBytes(32);

/**
 * A payment partner's message, signed with `key`, about a payment of nobody's: what it holds, a payer's number and the
 * partner's reference among it, is for no caller and no log line (T13, T57).
 */
function partnerMessage(key: Buffer) {
  return (): Promise<Prepared> => {
    const [id, transaction] = [`evt-${randomBytes(12).toString("hex")}`, `SIM-${randomBytes(12).toString("hex")}`];
    const payer = phoneSentinel("the payer's number");
    const body = { simulation: true, id, transaction: { kind: "collection", transaction, payer: payer.e164 } };
    const seconds = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", key)
      .update(`${seconds}.${JSON.stringify(body)}`)
      .digest("hex");
    const secret = (label: string, form: string) => ({ label, forms: [form], visibleTo: [] });
    return Promise.resolve({
      body,
      headers: { [SIGNATURE_HEADER]: `t=${seconds},v1=${signature}` },
      sentinels: [
        secret("the partner's message", id),
        secret("the partner's reference", transaction),
        payer,
        secret("the partner's signature", signature),
      ],
    });
  };
}

/** The rows: one per route the API registers (services/api/src/routes.ts, HANDLERS). */
export const MATRIX: readonly Row[] = [
  {
    // Public, about no object: every role gets the same answer, which carries only the clock.
    operationId: "getHealth",
    states: [
      { name: "the database answers", database: "answers", cells: everyRole({ status: 200, audience: "everyone" }) },
      {
        name: "the database is unreachable",
        database: "unreachable",
        cells: everyRole({ status: 503, audience: "everyone" }),
      },
    ],
  },
  {
    // Public too, for whoever watches from outside: that something Mon Bro does by itself is late, as the world's is, and
    // not what, nor since when. That all goes on is held by tests/src/studio/service.test.ts.
    operationId: "getWorkHealth",
    states: [
      {
        name: "something is late",
        database: "answers",
        cells: everyRole({ status: 503, audience: "everyone" }),
      },
      {
        name: "the database is unreachable",
        database: "unreachable",
        cells: everyRole({ status: 503, audience: "everyone" }),
      },
    ],
  },
  {
    // For the payment partner's servers alone: its signature is all that's checked, so every caller's session is
    // nothing to it (spec §15; T34).
    operationId: "receiveProviderEvent",
    states: [
      {
        name: "the partner's message",
        database: "answers",
        params: () => ({ provider: "simulated" }),
        request: partnerMessage(PARTNER_KEY),
        cells: everyRole({ status: 204, audience: "everyone" }),
      },
      {
        name: "a message signed by another",
        database: "answers",
        params: () => ({ provider: "simulated" }),
        request: partnerMessage(randomBytes(32)),
        cells: everyRole({ status: 401, code: "UNAUTHENTICATED", audience: "everyone", beforeLookup: false }),
      },
      {
        name: "another partner's",
        database: "answers",
        params: () => ({ provider: "another" }),
        request: partnerMessage(PARTNER_KEY),
        cells: everyRole({ status: 404, code: "NOT_FOUND", audience: "everyone" }),
      },
    ],
  },
  {
    // Mes paiements (B28; spec §27; T7, T9): each account's own, never another's, with our references alone.
    operationId: "listMyPayments",
    states: [
      { name: "the caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
      {
        name: "those that wait or are to be verified",
        database: "answers",
        request: () => Promise.resolve({ query: { state: ["pending", "to_verify"] } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that's no payment of the caller's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).payments.unasked.id } }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // One payment (B28): its buyer's alone; to the shop's people, the other buyer and Studio's, as one that never was
    // (T7), and so is a debit nobody asked for, to everyone.
    operationId: "getPaymentAttempt",
    states: [
      ...[
        ...(["paid", "second", "waiting", "wrong", "reversed", "returned"] as const),
        ...(["judged", "agreed", "lost", "undone", "paidOut", "recorded"] as const),
      ].map((which) => ({
        name: `the owning buyer's payment: ${which}`,
        database: "answers" as const,
        params: paymentAt(which),
        cells: buyerCells(self(200)),
      })),
      {
        name: "the other buyer's",
        database: "answers",
        params: paymentAt("others"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "the owning buyer's, of their place in a plan",
        database: "answers",
        params: (world) => ({ payment_id: planted(world).campaigns.places["buyer.owner"].payment }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's, of theirs",
        database: "answers",
        params: (world) => ({ payment_id: planted(world).campaigns.places["buyer.other"].payment }),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "the owning buyer's, of a place that counted, which became a purchase",
        database: "answers",
        params: (world) => ({ payment_id: planted(world).campaigns.places.counted.payment }),
        cells: buyerCells(self(200)),
      },
      {
        name: "a debit nobody asked for",
        database: "answers",
        params: paymentAt("unasked"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown payment",
        database: "answers",
        params: paymentAt("unknown"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // « Vérifier le statut » (B28; T41): the payment's buyer alone; whoever may not read it asks the partner nothing.
    operationId: "checkPaymentAttempt",
    states: [
      {
        name: "one whose outcome is known",
        database: "answers",
        params: paymentAt("paid"),
        cells: buyerCells(self(200)),
      },
      {
        name: "one that waits, and the partner doesn't answer",
        database: "answers",
        params: paymentAt("waiting"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a debit nobody asked for",
        database: "answers",
        params: paymentAt("unasked"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown payment",
        database: "answers",
        params: paymentAt("unknown"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // S09 / À vérifier (spec §19, §27; T7, T13): finance's and administration's; the world's wrong one and the debit
    // nobody asked for, and the other parts' worlds'. The app's sessions and support FORBIDDEN.
    operationId: "listStudioPaymentsToCheck",
    states: [
      { name: "the payments to check", database: "answers", cells: FINANCE_CELLS(studio(200)) },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S09 / Recherche (T13): by one whole reference, in the body, which no log line carries.
    operationId: "searchStudioPayments",
    states: [
      ...(["payment", "order", "account", "partner", "unasked", "unknown"] as const).map((by) => ({
        name: `by a reference: ${by}`,
        database: "answers" as const,
        request: paymentSearch(by),
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "no reference",
        database: "answers",
        request: paymentSearch("short"),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The shops' plans, every shop's (S06; T7, T9, T13): the three roles', counts alone. The app's sessions FORBIDDEN.
    operationId: "listStudioCampaigns",
    states: [
      { name: "every plan", database: "answers", cells: MONEY_CASE_CELLS(studio(200)) },
      {
        name: "those that ended",
        database: "answers",
        request: queried({ view: "ended" }),
        cells: MONEY_CASE_CELLS(studio(200)),
      },
      {
        name: "one shop's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { merchant_id: planted(world).shops.competitor } }),
        cells: MONEY_CASE_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: MONEY_CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One plan (S06; T7, T9, T13, T36): its terms, its numbers and what Mon Bro decided there, and why. Never who takes
    // part, nor a payment.
    operationId: "getStudioCampaign",
    states: [
      ...(["first", "competitor", "shown", "joined", "over", "sold", "stopped", "withdrawn", "moved"] as const).map(
        (which) => ({
          name: `the plan: ${which}`,
          database: "answers" as const,
          params: buyersPlan(which),
          cells: MONEY_CASE_CELLS(studio(200)),
        }),
      ),
      {
        name: "one that isn't there",
        database: "answers",
        params: buyersPlan("unknown"),
        cells: MONEY_CASE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Arrêter les nouvelles participations », « Reprendre… », « Annuler le plan » (S06; FQ143; T7, T36, T54, T72):
    // administration's alone, each with its reason, kept under its operator's name.
    operationId: "decideStudioCampaign",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: buyersPlan("deciding"),
        request: planDecided("stop", true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "resumed before it's stopped",
        database: "answers",
        params: buyersPlan("deciding"),
        request: planDecided("resume"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      ...(["stop", "resume", "cancel"] as const).map((act) => ({
        name: `a plan that runs, then: ${act}`,
        database: "answers" as const,
        params: buyersPlan("deciding"),
        request: planDecided(act),
        cells: ADMIN_ONLY(studio(201)),
      })),
      {
        name: "one decided already",
        database: "answers",
        params: buyersPlan("sold"),
        request: planDecided("cancel"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyersPlan("unknown"),
        request: planDecided("stop"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The Plans d'achat (S05; spec §19; FQ186; T7, T9, T12): support's and administration's, those that run or those that
    // ended, as anyone reads them, with all their zones and how many of their reports wait. Finance FORBIDDEN.
    operationId: "listStudioBuyingPlans",
    states: [
      { name: "those that run", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "those that ended",
        database: "answers",
        request: queried({ view: "ended" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Those somebody reported (S05; FQ186): a line each, whoever started it by their account reference, never who reported.
    operationId: "listStudioBuyingPlanReports",
    states: [
      { name: "the queue", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the decided ones",
        database: "answers",
        request: queried({ state: "decided" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One of them (S05; T7, T12, T13): its reports with their notes, the offers that answer it and what was decided; never
    // who reported it, nor anyone who is in it.
    operationId: "getStudioBuyingPlan",
    states: [
      ...(["reported", "open", "closed", "forgotten", "removed", "quiet"] as const).map((which) => ({
        name: `the Plan d'achat: ${which}`,
        database: "answers" as const,
        params: buyingPlan(which),
        cells: DOSSIER_CELLS(studio(200)),
      })),
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Garder » and « Retirer » (S05; FQ186; T7, T54): administration's alone, at the version read, for a reason. Last, the
    // one reported is kept for one of its reports, then removed for the other.
    operationId: "decideStudioBuyingPlan",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: buyingPlan("reported"),
        request: plansDecided("reported", "kept", 0, { keyless: true }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "from an older page",
        database: "answers",
        params: buyingPlan("reported"),
        request: plansDecided("reported", "removed", 0, { version: 1 }),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "one whose reports it doesn't name",
        database: "answers",
        params: buyingPlan("open"),
        request: plansDecided("open", "removed", 0),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        request: plansDecided("unknown", "removed", 0),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "the one reported, kept for one of its two",
        database: "answers",
        params: buyingPlan("reported"),
        request: plansDecided("reported", "kept", 0),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "then removed for the other",
        database: "answers",
        params: buyingPlan("reported"),
        request: plansDecided("reported", "removed", 1),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "one removed already",
        database: "answers",
        params: buyingPlan("reported"),
        request: plansDecided("reported", "kept", 1),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
    ],
  },
  {
    // One payment for finance and administration (S09; T7, T9, T56): the partner's word and reference beside ours, never
    // its message; the buyer by their account's reference alone.
    operationId: "getStudioPayment",
    states: [
      ...PAYMENTS_READ.map((which) => ({
        name: `the payment: ${which}`,
        database: "answers" as const,
        params: paymentAt(which),
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "the payment of a place that counted in a plan since decided",
        database: "answers",
        params: (world) => ({ payment_id: planted(world).campaigns.places.counted.payment }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "an unknown payment",
        database: "answers",
        params: paymentAt("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Vérifier le statut » (S09; T41), under the operator's name in the payment's history.
    operationId: "checkStudioPayment",
    states: [
      ...(["paid", "waiting", "unasked"] as const).map((which) => ({
        name: `the payment: ${which}`,
        database: "answers" as const,
        params: paymentAt(which),
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "an unknown payment",
        database: "answers",
        params: paymentAt("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S10's list (spec §17, §19; T7, T9, T13): finance's and administration's. The app's sessions and support FORBIDDEN.
    operationId: "listStudioRefunds",
    states: [
      { name: "every refund", database: "answers", cells: FINANCE_CELLS(studio(200)) },
      {
        name: "those to check",
        database: "answers",
        request: queried({ to_check: "true" }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "those that ended",
        database: "answers",
        request: () => Promise.resolve({ query: { state: ["confirmed", "cancelled"] } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One refund for finance and administration (S10; T7, T9, T56): the partner's word and reference beside ours, never
    // its message, nor whose it is.
    operationId: "getStudioRefund",
    states: [
      ...(["given", "refused", "others", "waiting"] as const).map((which) => ({
        name: `the refund: ${which}`,
        database: "answers" as const,
        params: refundAt(which),
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "an unknown refund",
        database: "answers",
        params: refundAt("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Vérifier le statut » (S10; T41; F16), with a reason, under the operator's name in the history.
    operationId: "reconcileStudioRefund",
    states: [
      ...(["given", "refused", "waiting"] as const).map((which) => ({
        name: `the refund: ${which}`,
        database: "answers" as const,
        params: refundAt(which),
        request: askingAgain,
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "an unknown refund",
        database: "answers",
        params: refundAt("unknown"),
        request: askingAgain,
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Suivre » (S10; spec §19; T54): who sends it follows it, at the version they saw.
    operationId: "followStudioRefund",
    states: [
      {
        name: "a refused refund",
        database: "answers",
        params: refundAt("refused"),
        request: following("refused"),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "a refund the buyer had",
        database: "answers",
        params: refundAt("given"),
        request: following("given"),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "one that changed since",
        database: "answers",
        params: refundAt("refused"),
        request: following("refused", "stale"),
        cells: FINANCE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      ...(["unmatched", "too late"] as const).map((kind) => ({
        name: `one ${kind}`,
        database: "answers" as const,
        params: refundAt("refused"),
        request: following("refused", kind),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "an unknown refund",
        database: "answers",
        params: refundAt("unknown"),
        request: following("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Relancer le remboursement » (S10; T41, T54; F12): once for each refused refund, by finance, then the admin.
    operationId: "relaunchStudioRefund",
    states: [
      {
        name: "without a key",
        database: "answers",
        params: refundAt("refused"),
        request: relaunching("refused", "everyone", true),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a refund the buyer had",
        database: "answers",
        params: refundAt("given"),
        request: relaunching("given"),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a refused refund, which finance makes again before the admin tries",
        database: "answers",
        params: refundAt("refused"),
        request: relaunching("refused"),
        cells: studioCells({
          finance: studio(201),
          admin: studio(409, "STATE_CONFLICT"),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "the other buyer's, which only the admin saw as it is now",
        database: "answers",
        params: refundAt("others"),
        request: relaunching("others", "studio.admin"),
        cells: studioCells({
          finance: studio(409, "VERSION_CONFLICT"),
          admin: studio(201),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "an unknown refund",
        database: "answers",
        params: refundAt("unknown"),
        request: relaunching("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S11's list (FQ124; T7, T13): finance's and administration's. The app's sessions and support FORBIDDEN.
    operationId: "listStudioPayouts",
    states: [
      { name: "every payout", database: "answers", cells: FINANCE_CELLS(studio(200)) },
      {
        name: "those to send",
        database: "answers",
        request: queried({ state: "preparing" }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "one branch's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { branch_id: planted(world).payouts.paid.branch } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "an unknown branch's",
        database: "answers",
        request: () => Promise.resolve({ query: { branch_id: unknownId("brn") } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One payout for finance and administration (S11; T7, T9, T13, T56): its sales and the partner's word, never the
    // account's number, nor who bought. One with nothing left to pay reads as one that never was.
    operationId: "getStudioPayout",
    states: [
      ...(["kept", "sent", "doubtful", "refused", "paid", "received", "returned", "recorded"] as const).map(
        (which) => ({
          name: `the payout: ${which}`,
          database: "answers" as const,
          params: payoutAt(which),
          cells: FINANCE_CELLS(studio(200)),
        }),
      ),
      ...(["emptied", "unknown"] as const).map((which) => ({
        name: `the payout: ${which}`,
        database: "answers" as const,
        params: payoutAt(which),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      })),
    ],
  },
  {
    // The sales whose money can't be paid out yet (S11; T42): why, and the case or the refund to follow.
    operationId: "listStudioHeldSales",
    states: [
      { name: "every one", database: "answers", cells: FINANCE_CELLS(studio(200)) },
      {
        name: "one branch's, with its money",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { state: "waiting", branch_id: planted(world).payouts.emptied.branch } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "an unknown branch's",
        database: "answers",
        request: () => Promise.resolve({ query: { branch_id: unknownId("brn") } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // What each shop would receive (S11 / Approbation; FQ124), the operator's own for ten minutes. One that never was
    // refuses the whole, without saying which.
    operationId: "previewStudioPayouts",
    states: [
      {
        name: "one that leaves, one sent already and one whose sale waits again",
        database: "answers",
        request: toSend("kept", "sent", "emptied"),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "one that never was beside it",
        database: "answers",
        request: toSend("kept", "unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The sending of exactly that (S11; FQ124; T41, T54): finance's own payout, then the admin's.
    operationId: "sendStudioPayouts",
    states: [
      {
        name: "without a key",
        database: "answers",
        request: sending(() => "kept", { keyless: true }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      ...(["other", "unknown"] as const).map((previews) => ({
        name: `a preview of ${previews === "other" ? "the other operator's" : "nobody's"}`,
        database: "answers" as const,
        request: sending(() => "kept", { previews }),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      })),
      {
        name: "nothing that can leave",
        database: "answers",
        request: sending(() => "emptied"),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the operator's own",
        database: "answers",
        request: sending((role) => (role === "studio.finance" ? "finance" : "admin")),
        cells: FINANCE_CELLS(studio(201)),
      },
    ],
  },
  {
    // « Vérifier le statut » (S11; T41; F16), with a reason, under the operator's name in the history. It sends nothing.
    operationId: "reconcileStudioPayout",
    states: [
      ...(["kept", "sent", "doubtful", "paid", "received"] as const).map((which) => ({
        name: `the payout: ${which}`,
        database: "answers" as const,
        params: payoutAt(which),
        request: askingOfPayout,
        cells: FINANCE_CELLS(studio(200)),
      })),
      ...(["emptied", "unknown"] as const).map((which) => ({
        name: `the payout: ${which}`,
        database: "answers" as const,
        params: payoutAt(which),
        request: askingOfPayout,
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      })),
    ],
  },
  {
    // The money's measures (spec §33; T6, T9): finance and administration alone, counts and times, and no name.
    operationId: "getStudioMoneyHealth",
    states: [{ name: "with money of every kind", database: "answers", cells: FINANCE_CELLS(studio(200)) }],
  },
  {
    // The partner's statements (S12; T7, T9, T40): finance and administration alone, each reading in the trail.
    operationId: "listStudioStatements",
    states: [
      { name: "every statement", database: "answers", cells: FINANCE_CELLS(studio(200)) },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a day" }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    operationId: "getStudioStatement",
    states: [
      {
        name: "a statement that differs",
        database: "answers",
        params: (world) => ({ statement_id: planted(world).statement }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "an unknown statement",
        database: "answers",
        params: () => ({ statement_id: unknownId("stm") }),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The differences with the partner (S12 / Écarts; F13): each side's sums, and the sales one holds.
    operationId: "listStudioDifferences",
    states: [
      { name: "every difference", database: "answers", cells: FINANCE_CELLS(studio(200)) },
      {
        name: "those open",
        database: "answers",
        request: queried({ state: "open" }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "those whose correction waits for someone",
        database: "answers",
        request: queried({ state: "correction_proposed" }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "a statement's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { statement_id: planted(world).statement } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "an unknown statement's",
        database: "answers",
        request: () => Promise.resolve({ query: { statement_id: unknownId("stm") } }),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One difference (S12; T7, T9, T14): its proofs' files, for these two alone, each reading in the trail.
    operationId: "getStudioDifference",
    states: [
      ...(["held", "fee", "wrong", "unasked", "refund", "payout", "began", "left", "put"] as const).map((which) => ({
        name: `the difference: ${which}`,
        database: "answers" as const,
        params: differenceAt(which),
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "an unknown difference",
        database: "answers",
        params: differenceAt("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Vérifier auprès du partenaire » (S12; T34, T41): this server has no partner here, so nothing answers.
    operationId: "reconcileStudioDifference",
    states: [
      ...(["held", "fee", "wrong", "refund", "payout", "left"] as const).map((which) => ({
        name: `the difference: ${which}`,
        database: "answers" as const,
        params: differenceAt(which),
        request: askingOfDifference,
        cells: FINANCE_CELLS(studio(200)),
      })),
      {
        name: "an unknown difference",
        database: "answers",
        params: differenceAt("unknown"),
        request: askingOfDifference,
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Suivre » a difference (S12; spec §19; T54): who sends it follows it, at the version they saw.
    operationId: "followStudioDifference",
    states: [
      {
        name: "the difference that holds a sale",
        database: "answers",
        params: differenceAt("held"),
        request: followingDifference("held"),
        cells: FINANCE_CELLS(studio(200)),
      },
      {
        name: "one that changed since",
        database: "answers",
        params: differenceAt("held"),
        request: followingDifference("held", "stale"),
        cells: FINANCE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "one that's settled",
        database: "answers",
        params: differenceAt("refund"),
        request: followingDifference("refund"),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      ...(["unmatched", "too late"] as const).map((kind) => ({
        name: `one ${kind}`,
        database: "answers" as const,
        params: differenceAt("held"),
        request: followingDifference("held", kind),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "an unknown difference",
        database: "answers",
        params: differenceAt("unknown"),
        request: followingDifference("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The partner's written answer, or another proof, on a difference (S12; T14, T54): the caller's own checked file.
    operationId: "addStudioDifferenceProofs",
    states: [
      {
        name: "without a key",
        database: "answers",
        params: differenceAt("held"),
        request: differenceProofs("held", "differences", "keyless"),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "without a version",
        database: "answers",
        params: differenceAt("held"),
        request: differenceProofs("held", "differences", "unmatched"),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "on one that changed since",
        database: "answers",
        params: differenceAt("held"),
        request: differenceProofs("held", "differences", "stale"),
        cells: FINANCE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a file that isn't checked yet",
        database: "answers",
        params: differenceAt("held"),
        request: differenceProofs("held", "waiting"),
        cells: FINANCE_CELLS(studio(409, "MEDIA_NOT_READY")),
      },
      {
        name: "on an unknown difference",
        database: "answers",
        params: differenceAt("unknown"),
        request: differenceProofs("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "the caller's own, ready",
        database: "answers",
        params: differenceAt("held"),
        request: differenceProofs("held"),
        cells: FINANCE_CELLS(studio(201)),
      },
    ],
  },
  {
    // « Rendre cet argent » (S12; spec §17; T39, T43, T54): money nobody asked for, or of another sum than asked, once.
    operationId: "giveBackStudioDifference",
    states: [
      {
        name: "without a key",
        database: "answers",
        params: differenceAt("unasked"),
        request: givingBack("unasked", "everyone", true),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      ...(["held", "fee", "refund", "payout"] as const).map((which) => ({
        name: `a difference whose money isn't nobody's: ${which}`,
        database: "answers" as const,
        params: differenceAt(which),
        request: givingBack(which),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      })),
      {
        name: "a debit nobody asked for, which finance gives back before the admin tries",
        database: "answers",
        params: differenceAt("unasked"),
        request: givingBack("unasked"),
        cells: studioCells({
          finance: studio(201),
          admin: studio(409, "STATE_CONFLICT"),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "a buyer's, of another sum than asked, which only the admin saw as it is now",
        database: "answers",
        params: differenceAt("wrong"),
        request: givingBack("wrong", "studio.admin"),
        cells: studioCells({
          finance: studio(409, "VERSION_CONFLICT"),
          admin: studio(201),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "an unknown difference",
        database: "answers",
        params: differenceAt("unknown"),
        request: givingBack("unknown"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Proposer un ajustement » (S12; spec §16; FQ127; T43, T54): one the server offers, with why. It moves nothing.
    operationId: "proposeStudioDifferenceCorrection",
    states: [
      {
        name: "without a key",
        database: "answers",
        params: differenceAt("held"),
        request: correcting("held", "keep_ours", "keyless"),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "on one that changed since",
        database: "answers",
        params: differenceAt("held"),
        request: correcting("held", "keep_ours", "stale"),
        cells: FINANCE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      ...(
        [
          ["one that its difference doesn't have", "held", "loss"],
          ["about one that's settled", "refund", "loss"],
          ["while another waits", "fee", "partner_fee"],
          ["a loss of money that our books don't miss", "began", "loss"],
          ["money that came in, while the partner lacks a sale that our books have", "began", "own_money"],
        ] as const
      ).map(([name, which, kind]) => ({
        name,
        database: "answers" as const,
        params: differenceAt(which),
        request: correcting(which, kind),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      })),
      ...(
        [
          ["our side of the sale it holds", "held", "keep_ours"],
          ["what Mon Bro put in itself", "put", "own_money"],
        ] as const
      ).map(([name, which, kind]) => ({
        name: `${name}, which finance proposes before the admin tries`,
        database: "answers" as const,
        params: differenceAt(which),
        request: correcting(which, kind),
        cells: studioCells({
          finance: studio(201),
          admin: studio(409, "STATE_CONFLICT"),
          support: FORBIDDEN_STUDIO,
        }),
      })),
      {
        name: "about an unknown difference",
        database: "answers",
        params: differenceAt("unknown"),
        request: correcting("unknown", "loss"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Who bears a payment the partner took back (S07; spec §17; FQ127; T43, T54): once its statement has it. It moves nothing.
    operationId: "proposeStudioCaseCorrection",
    states: [
      {
        name: "without a key",
        database: "answers",
        params: moneyCaseAt("bearing"),
        request: bearing("bearing", "loss", "keyless"),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "on a case that changed since",
        database: "answers",
        params: moneyCaseAt("bearing"),
        request: bearing("bearing", "loss", "stale"),
        cells: FINANCE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      ...(
        [
          ["before a statement of the partner's has it", "recovering"],
          ["of one whose money is all back", "recovered"],
          ["on a case about something else", "dispute"],
          ["while another waits", "borne"],
          ["once it's settled", "settled"],
        ] as const
      ).map(([name, which]) => ({
        name,
        database: "answers" as const,
        params: moneyCaseAt(which),
        request: bearing(which, "loss"),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      })),
      {
        name: "its shop, which finance proposes before the admin tries",
        database: "answers",
        params: moneyCaseAt("bearing"),
        request: bearing("bearing", "shop_bears"),
        cells: studioCells({
          finance: studio(201),
          admin: studio(409, "STATE_CONFLICT"),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        // Finance works the cases about money alone: another is missing to it (T7).
        name: "on a case that isn't about money",
        database: "answers",
        params: caseAt("reviewed"),
        request: bearing("reviewed", "loss"),
        cells: studioCells({
          finance: studio(404, "NOT_FOUND"),
          admin: studio(409, "STATE_CONFLICT"),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "on an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: bearing("bearing", "loss"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Approuver » or « Refuser » (S12; spec §16; FQ127; T7, T40, T54): another person than its author approves it, once.
    operationId: "decideStudioCorrection",
    states: [
      {
        name: "without a key",
        database: "answers",
        params: correctionAt("waiting"),
        request: decidingCorrection("waiting", "approve", "keyless"),
        cells: FINANCE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "one that changed since",
        database: "answers",
        params: correctionAt("waiting"),
        request: decidingCorrection("waiting", "refuse", "stale"),
        cells: FINANCE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "one that was refused",
        database: "answers",
        params: correctionAt("refused"),
        request: decidingCorrection("refused", "approve"),
        cells: FINANCE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a loss that finance proposed, which only the admin approves",
        database: "answers",
        params: correctionAt("waiting"),
        request: decidingCorrection("waiting", "approve"),
        cells: studioCells({
          finance: { ...FORBIDDEN_STUDIO, beforeLookup: false },
          admin: studio(201),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "our side of what no line tells of, which finance proposed and only the admin approves",
        database: "answers",
        params: correctionAt("ours"),
        request: decidingCorrection("ours", "approve"),
        cells: studioCells({
          finance: { ...FORBIDDEN_STUDIO, beforeLookup: false },
          admin: studio(201),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "the loss of a payment taken back, which the admin approves: its shop then reads it",
        database: "answers",
        params: correctionAt("onCase"),
        request: decidingCorrection("onCase", "approve"),
        cells: studioCells({
          finance: { ...FORBIDDEN_STUDIO, beforeLookup: false },
          admin: studio(201),
          support: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "an unknown one",
        database: "answers",
        params: correctionAt("unknown"),
        request: decidingCorrection("unknown", "approve"),
        cells: FINANCE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Public: the same answer for every caller and every number (T21).
    operationId: "requestSignInCode",
    states: [
      { name: "a new number", database: "answers", request: codeRequest(), cells: everyRole(self(202)) },
      {
        name: "a number inside its resend timer",
        database: "answers",
        request: codeRequest(async (inject, phone, installation) => {
          await askCode(inject, phone, installation);
        }),
        cells: everyRole(self(429, "RATE_LIMITED")),
      },
    ],
  },
  {
    operationId: "verifySignInCode",
    states: [
      {
        name: "a right code, for the app",
        database: "answers",
        request: verifyRequest({ client: "app" }),
        cells: everyRole(self(200)),
      },
      {
        name: "a right code, for Studio, from staff",
        database: "answers",
        request: verifyRequest({ client: "studio", staff: true }),
        cells: everyRole(self(200)),
      },
      {
        name: "a right code, for Studio, from a number that isn't staff",
        database: "answers",
        request: verifyRequest({ client: "studio" }),
        cells: everyRole(self(403, "FORBIDDEN")),
      },
      {
        name: "a wrong code",
        database: "answers",
        request: verifyRequest({ client: "app", code: wrongCode }),
        cells: everyRole(self(422, "CODE_INVALID")),
      },
      {
        name: "a right code from another installation",
        database: "answers",
        request: verifyRequest({ client: "studio", staff: true, elsewhere: true }),
        cells: everyRole(self(422, "CODE_INVALID")),
      },
      {
        name: "a code already used",
        database: "answers",
        request: verifyRequest({ client: "app", usedBefore: true }),
        cells: everyRole(self(422, "CODE_EXPIRED")),
      },
    ],
  },
  {
    operationId: "enrollSecondFactor",
    states: [
      {
        name: "staff inside the enrolment window",
        database: "answers",
        request: secondFactorRequest({ url: "enrollment", staff: "enrolling" }),
        cells: everyRole(self(200)),
      },
      {
        name: "staff already enrolled",
        database: "answers",
        request: secondFactorRequest({ url: "enrollment", staff: "enrolled" }),
        cells: everyRole(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a token from another installation",
        database: "answers",
        request: secondFactorRequest({ url: "enrollment", staff: "enrolling", elsewhere: true }),
        cells: everyRole(UNAUTHENTICATED),
      },
      {
        name: "staff whose role was revoked since the code",
        database: "answers",
        request: secondFactorRequest({ url: "enrollment", staff: "enrolling", revoked: true }),
        cells: everyRole(self(403, "FORBIDDEN")),
      },
    ],
  },
  {
    operationId: "verifySecondFactor",
    states: [
      {
        name: "the right code",
        database: "answers",
        request: secondFactorRequest({ url: "verify", staff: "enrolled", code: "right" }),
        cells: everyRole(self(200)),
      },
      {
        name: "a wrong code",
        database: "answers",
        request: secondFactorRequest({ url: "verify", staff: "enrolled", code: "wrong" }),
        cells: everyRole(self(422, "TOTP_INVALID")),
      },
      {
        name: "a locked account",
        database: "answers",
        request: secondFactorRequest({ url: "verify", staff: "locked", code: "right" }),
        cells: everyRole(self(429, "RATE_LIMITED")),
      },
      {
        name: "a token from another installation",
        database: "answers",
        request: secondFactorRequest({ url: "verify", staff: "enrolled", code: "right", elsewhere: true }),
        cells: everyRole(UNAUTHENTICATED),
      },
      {
        name: "staff whose role was revoked since the code",
        database: "answers",
        request: secondFactorRequest({ url: "verify", staff: "enrolled", code: "right", revoked: true }),
        cells: everyRole(self(403, "FORBIDDEN")),
      },
    ],
  },
  {
    operationId: "refreshSession",
    states: [
      {
        name: "the caller's own refresh token, from its installation",
        database: "answers",
        request: refreshRequest({}),
        cells: byKind(UNAUTHENTICATED, self(200), self(200)),
      },
      {
        name: "a retry within 30 seconds",
        database: "answers",
        request: refreshRequest({ before: "refresh" }),
        cells: byKind(UNAUTHENTICATED, self(200), self(200)),
      },
      {
        name: "the caller's own refresh token, from another installation",
        database: "answers",
        request: refreshRequest({ elsewhere: true }),
        cells: everyRole(UNAUTHENTICATED),
      },
      {
        name: "after signing out",
        database: "answers",
        request: refreshRequest({ before: "sign-out" }),
        cells: everyRole(UNAUTHENTICATED),
      },
    ],
  },
  {
    operationId: "signOut",
    states: [{ name: "signed in", database: "answers", cells: byKind(UNAUTHENTICATED, self(204), self(204)) }],
  },
  {
    // The caller's own profile: a buyer's own; a Studio session isn't the app's (T6).
    operationId: "getMe",
    states: [{ name: "signed in", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) }],
  },
  {
    operationId: "updateMe",
    states: [
      {
        name: "a new name at the current version",
        database: "answers",
        request: profileChange(newName, (current) => `"${String(current)}"`),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a new name at another version",
        database: "answers",
        request: profileChange(newName, (current) => `"${String(current + 1)}"`),
        cells: byKind(UNAUTHENTICATED, self(409, "VERSION_CONFLICT"), UNAUTHENTICATED),
      },
      {
        name: "a new name without If-Match",
        database: "answers",
        request: profileChange(newName, () => undefined),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "an open interest category",
        database: "answers",
        request: async (context) =>
          profileChange(
            () => ({ body: { interest_category_ids: [context.world.ids.category] }, sentinels: [] }),
            (current) => `"${String(current)}"`,
          )(context),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "an unknown interest category",
        database: "answers",
        request: profileChange(
          () => ({ body: { interest_category_ids: [random("cat")] }, sentinels: [] }),
          (current) => `"${String(current)}"`,
        ),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // The role's own city and Mes zones; a Studio session isn't the app's (T6). Last of the app's
    // rows: a save leaves out the archived choice, which getMe's cells read before.
    operationId: "replaceMyZones",
    states: [
      {
        name: "Mes zones at the current version",
        database: "answers",
        request: zonesRequest((current) => `"${String(current)}"`),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "Mes zones at another version",
        database: "answers",
        request: zonesRequest((current) => `"${String(current + 1)}"`),
        cells: byKind(UNAUTHENTICATED, self(409, "VERSION_CONFLICT"), UNAUTHENTICATED),
      },
      {
        name: "Mes zones without If-Match",
        database: "answers",
        request: zonesRequest(() => undefined),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "a zone Studio archived",
        database: "answers",
        request: zonesRequest((current) => `"${String(current)}"`, true),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Anyone signed in to the app may register: each becomes the owner of its own (spec §18). First
    // of Espace Pro's rows, so every answer after it is scanned for the merchants the cells made.
    operationId: "createMerchant",
    states: [
      {
        name: "a merchant in an open zone",
        database: "answers",
        request: registrationRequest("fresh"),
        cells: byKind(UNAUTHENTICATED, ofOwner(201), UNAUTHENTICATED),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: registrationRequest("replay"),
        cells: byKind(UNAUTHENTICATED, ofOwner(201), UNAUTHENTICATED),
      },
      {
        name: "the same key with another business name",
        database: "answers",
        request: registrationRequest("mismatch"),
        cells: byKind(UNAUTHENTICATED, ofOwner(409, "IDEMPOTENCY_MISMATCH"), UNAUTHENTICATED),
      },
      {
        name: "a zone Studio archived",
        database: "answers",
        request: registrationRequest("archived"),
        cells: byKind(UNAUTHENTICATED, ofOwner(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "a phone number in the business name",
        database: "answers",
        request: registrationRequest("number"),
        cells: byKind(UNAUTHENTICATED, ofOwner(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: registrationRequest("keyless"),
        cells: byKind(UNAUTHENTICATED, ofOwner(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Espace Pro's context: each person's own merchants, branches, roles and capabilities (T20).
    operationId: "getMyPro",
    states: [{ name: "signed in", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) }],
  },
  {
    // The merchant's record, with Studio's reason: its owner's alone (spec §18).
    operationId: "getMerchant",
    states: [
      {
        name: "the world's merchant",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        cells: ownerCells(ofOwner(200)),
      },
      {
        // What Studio asks about one of them, and why, to its owner alone (FQ146).
        name: "the owner's shop with addresses added",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.addresses.asked.merchant }),
        cells: shopCells({ "staff.owner": ofOwner(200) }),
      },
      {
        name: "the competitor",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown merchant",
        database: "answers",
        params: () => ({ merchant_id: unknownId("mer") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // The owner's change (T54): the policy, then the text and the header, then the version.
    operationId: "updateMerchant",
    states: [
      {
        name: "a new business name at the current version",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: merchantChange(current),
        cells: ownerCells(ofOwner(200)),
      },
      {
        name: "a new business name at another version",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: merchantChange(another),
        cells: ownerCells(ofOwner(409, "VERSION_CONFLICT")),
      },
      {
        name: "a new business name without If-Match",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: merchantChange(() => undefined),
        cells: ownerCells(ofOwner(422, "INVALID_REQUEST")),
      },
      {
        name: "a phone number in the business name",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: merchantChange(current, true),
        cells: ownerCells(ofOwner(422, "INVALID_REQUEST")),
      },
      {
        name: "the competitor",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        request: merchantChange(() => '"1"'),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    operationId: "createBranch",
    states: [
      {
        name: "a branch in an open zone",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: branchRequest("fresh"),
        cells: ownerCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: branchRequest("replay"),
        cells: ownerCells(ofBranch(201)),
      },
      {
        name: "a zone Studio archived",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: branchRequest("archived"),
        cells: ownerCells(ofBranch(422, "ZONE_NOT_ACTIVE")),
      },
      {
        name: "a phone number in the address",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: branchRequest("number"),
        cells: ownerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: branchRequest("keyless"),
        cells: ownerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the competitor",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        request: branchRequest("fresh", (w) => w.shops.competitor),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // A branch: the owner and that branch's own staff; another branch's staff NOT_FOUND (spec §18).
    operationId: "getBranch",
    states: [
      {
        name: "an address with its own check",
        database: "answers",
        params: addressAt("asked"),
        cells: shopCells({ "staff.owner": ofBranch(200) }),
      },
      {
        name: "the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: shopCells({
          "staff.owner": ofBranch(200),
          "staff.manager": ofBranch(200),
          "staff.finance": ofBranch(200),
          "seller.eligible_branch": ofBranch(200),
          "cashier.branch": ofBranch(200),
        }),
      },
      {
        name: "the second branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": ofBranch(200) }),
      },
      {
        name: "a branch in a zone Studio archived",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.archivedBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200) }),
      },
      {
        // Suspended from S14 (every feature off there): its staff keep their access (A14).
        name: "the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "staff.suspended_branch": ofBranch(200) }),
      },
      {
        name: "the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    operationId: "updateBranch",
    states: [
      {
        name: "a new landmark at the current version",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: branchChange(current),
        cells: managerCells(ofBranch(200)),
      },
      {
        name: "a fresh photo of the caller's own added to the branch's photo",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: photoChange(),
        cells: managerCells(ofBranch(200)),
      },
      {
        name: "a new landmark at another version",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: branchChange(another),
        cells: managerCells(ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "a new landmark without If-Match",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: branchChange(() => undefined),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a phone number in the name",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: branchChange(current, { number: true }),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a new landmark at the second branch, where the manager doesn't work",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        request: branchChange(current, { branch: (w) => w.shops.otherBranch, readers: SECOND_BRANCH_STAFF }),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "what the second branch says of itself",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        request: presentationChange(),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "a phone number in what it says of itself",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        request: presentationChange({ number: true }),
        cells: shopCells({
          "staff.owner": ofBranch(422, "INVALID_REQUEST"),
          "cashier.other_branch": FORBIDDEN_PRO,
        }),
      },
      {
        // Suspended from S14: no new activity of the five features, but its fiche is its staff's (A14).
        name: "a new landmark at the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        request: branchChange(current, { branch: (w) => w.shops.suspendedBranch, readers: SUSPENDED_BRANCH_STAFF }),
        cells: shopCells({ "staff.owner": ofBranch(200), "staff.suspended_branch": ofBranch(200) }),
      },
      {
        name: "a new landmark at the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: branchChange(current, { branch: (w) => w.shops.competitorBranch, readers: [] }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // What guests will see (W03): the public storefront alone, for the owner or a manager there.
    operationId: "getStorefrontPreview",
    states: [
      {
        name: "the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: managerCells(ofStorefront(200)),
      },
      {
        name: "the second branch, where the manager doesn't work",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: shopCells({ "staff.owner": ofStorefront(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "a branch in a zone Studio archived",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.archivedBranch }),
        cells: shopCells({ "staff.owner": ofStorefront(200) }),
      },
      {
        // Its standing closed (a route test reads it), still published: an existing link explains it.
        name: "the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: shopCells({ "staff.owner": ofStorefront(200), "staff.suspended_branch": ofStorefront(200) }),
      },
      {
        name: "the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // The owner's submission (M02; spec §18): its receipt, the policy, the state, the documents, then
    // what's missing; the answer the owner's Verification. Last of the branch rows: the owner's second
    // merchant is submitted here.
    operationId: "submitVerification",
    states: [
      {
        name: "the owner's complete dossier, the same key and body again",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.ready }),
        request: submissionRequest("replay"),
        cells: shopCells({ "staff.owner": ofOwner(201) }),
      },
      {
        name: "a dossier already submitted",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.ready }),
        request: submissionRequest("again"),
        cells: shopCells({ "staff.owner": ofOwner(409, "STATE_CONFLICT") }),
      },
      {
        name: "the world's merchant, with a branch in an archived zone and branches without photos",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: submissionRequest("incomplete"),
        cells: ownerCells(ofOwner(422, "VERIFICATION_INCOMPLETE")),
      },
      {
        name: "an identity document named with a branch",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: submissionRequest("misplaced"),
        cells: ownerCells(ofOwner(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: submissionRequest("keyless"),
        cells: ownerCells(ofOwner(422, "INVALID_REQUEST")),
      },
      {
        name: "the competitor",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        request: submissionRequest("incomplete"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // An address sent for its own check (M02, M20; FQ146), by its shop's owner alone: its receipt, the policy, the
    // state, the documents, then what's missing. The answer is the owner's BranchCheck.
    operationId: "submitBranchCheck",
    states: [
      {
        name: "the owner's address, the same key and body again",
        database: "answers",
        params: addressAt("ready"),
        request: addressRequest("replay"),
        cells: shopCells({ "staff.owner": ofOwner(201) }),
      },
      {
        name: "an address already sent",
        database: "answers",
        params: addressAt("ready"),
        request: addressRequest("plain"),
        cells: shopCells({ "staff.owner": ofOwner(409, "STATE_CONFLICT") }),
      },
      {
        name: "an address Studio asked a document of, without it",
        database: "answers",
        params: addressAt("asked"),
        request: addressRequest("plain"),
        cells: shopCells({ "staff.owner": ofOwner(422, "VERIFICATION_INCOMPLETE") }),
      },
      {
        name: "the world's first branch, judged with its shop's file",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: addressRequest("plain"),
        // Those who work there read FORBIDDEN; the shop's staff elsewhere, that there's no such address (T7).
        cells: shopCells({
          "staff.owner": ofOwner(409, "STATE_CONFLICT"),
          "staff.manager": FORBIDDEN_PRO,
          "staff.finance": FORBIDDEN_PRO,
          "seller.eligible_branch": FORBIDDEN_PRO,
          "cashier.branch": FORBIDDEN_PRO,
        }),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: addressAt("ready"),
        request: addressRequest("keyless"),
        cells: shopCells({ "staff.owner": ofOwner(422, "INVALID_REQUEST") }),
      },
      {
        name: "the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: addressRequest("plain"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: addressRequest("plain"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // « Argent de la boutique » (M18; T7, T9, T20): the branch's sums alone, for its owner and its finance.
    operationId: "getBranchFinances",
    states: [
      {
        name: "the first branch's",
        database: "answers",
        params: branchCasesAt("first"),
        cells: moneyCells(ofBranch(200)),
      },
      {
        name: "the shop's that's paid",
        database: "answers",
        params: branchCasesAt("paid"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "the merchant's second branch's",
        database: "answers",
        params: branchCasesAt("second"),
        cells: secondMoneyCells(ofBranch(200)),
      },
      { name: "an unknown branch's", database: "answers", params: branchCasesAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // « Bloqué » (M18; T7, T9, T20, T42): each sale with every reason. Never the customer, their words, payment or case; the
    // shop's own case about it, for the owner alone.
    operationId: "listBranchBlockedSales",
    states: [
      {
        name: "the first branch's",
        database: "answers",
        params: branchCasesAt("first"),
        cells: moneyCells(ofBranch(200)),
      },
      {
        name: "the first two",
        database: "answers",
        params: branchCasesAt("first"),
        request: queried({ limit: "2" }),
        cells: moneyCells(ofBranch(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        params: branchCasesAt("first"),
        request: queried({ cursor: "not a place" }),
        cells: moneyCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the merchant's second branch's",
        database: "answers",
        params: branchCasesAt("second"),
        cells: secondMoneyCells(ofBranch(200)),
      },
      { name: "an unknown branch's", database: "answers", params: branchCasesAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // The branch's payouts (M18; T7, T9, T13, T20): their sums and the account by two digits, never who sent them or what the
    // partner said.
    operationId: "listBranchPayouts",
    states: [
      {
        name: "the first branch's",
        database: "answers",
        params: branchCasesAt("first"),
        cells: moneyCells(ofBranch(200)),
      },
      {
        name: "the shop's that's paid",
        database: "answers",
        params: branchCasesAt("paid"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "those paid, one at a time",
        database: "answers",
        params: branchCasesAt("paid"),
        request: queried({ state: "paid", limit: "1" }),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        params: branchCasesAt("first"),
        request: queried({ cursor: "not a place" }),
        cells: moneyCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the merchant's second branch's",
        database: "answers",
        params: branchCasesAt("second"),
        cells: secondMoneyCells(ofBranch(200)),
      },
      { name: "an unknown branch's", database: "answers", params: branchCasesAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // One of them (M18; T7, T20), with its sales; another branch's, or another shop's, isn't there.
    operationId: "getBranchPayout",
    states: [
      ...(["received", "returned", "leaving", "prepared", "recorded"] as const).map((which) => ({
        name: `the shop's that's paid: ${which}`,
        database: "answers" as const,
        params: branchPayoutAt(which),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      })),
      ...(["paid", "emptied", "unknown"] as const).map((which) => ({
        name: { paid: "another shop's", emptied: "another shop's, whose sale waits again", unknown: "an unknown one" }[
          which
        ],
        database: "answers" as const,
        params: branchPayoutAt(which),
        cells: shopCells({}),
      })),
      {
        name: "the owner's other shop's, asked for at the first branch",
        database: "answers",
        params: branchPayoutAt("received", "first"),
        cells: moneyCells(NOT_FOUND_PRO),
      },
    ],
  },
  {
    // « Compte de versement » (M18; FQ129; T7, T9, T13, T20): the owner's, and whoever reads the payouts at a branch of the
    // shop; its other staff FORBIDDEN. The number is its last two digits, and the name it's in is in no answer.
    operationId: "getPayoutAccount",
    states: [
      {
        name: "the shop that's paid",
        database: "answers",
        params: accountAt("paid"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "the world's merchant, which Studio hasn't approved",
        database: "answers",
        params: accountAt("merchant"),
        cells: { ...ownerCells(ofBranch(200)), "staff.finance": ofBranch(200) },
      },
      {
        name: "the competitor's",
        database: "answers",
        params: accountAt("competitor"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      { name: "an unknown merchant's", database: "answers", params: accountAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // The code that changes it (T21; spec §32), sent to the owner's own number: its last two digits, for them alone.
    operationId: "requestPayoutAccountCode",
    states: [
      {
        name: "the owner's, for the shop that's paid",
        database: "answers",
        params: accountAt("paid"),
        request: accountCode("first"),
        cells: paidCells(self(202)),
      },
      {
        name: "another inside its resend timer",
        database: "answers",
        params: accountAt("paid"),
        request: accountCode("again"),
        cells: paidCells(self(429, "RATE_LIMITED")),
      },
      {
        name: "the world's merchant, which Studio hasn't approved",
        database: "answers",
        params: accountAt("merchant"),
        request: accountCode("first"),
        cells: ownerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown merchant",
        database: "answers",
        params: accountAt("unknown"),
        request: accountCode("first"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Another account (M18; FQ129; T13, T54): the owner's alone, with their code.
    operationId: "changePayoutAccount",
    states: [
      {
        name: "with a right code",
        database: "answers",
        params: accountAt("paid"),
        request: accountChange("right"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: accountAt("paid"),
        request: accountChange("replay"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "with a wrong code",
        database: "answers",
        params: accountAt("paid"),
        request: accountChange("wrong"),
        cells: paidCells(ofBranch(422, "CODE_INVALID")),
      },
      {
        name: "with a code already used",
        database: "answers",
        params: accountAt("paid"),
        request: accountChange("used"),
        cells: paidCells(ofBranch(422, "CODE_EXPIRED")),
      },
      {
        name: "on a network that isn't offered",
        database: "answers",
        params: accountAt("paid"),
        request: accountChange("network"),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: accountAt("paid"),
        request: accountChange("keyless"),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the world's merchant, which Studio hasn't approved",
        database: "answers",
        params: accountAt("merchant"),
        request: accountChange("right"),
        cells: ownerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown merchant",
        database: "answers",
        params: accountAt("unknown"),
        request: accountChange("right"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A signed upload URL for one file (ADR-010; T14): a photo from the owner or a manager there, a
    // verification document from the owner alone; the answer the caller's own (self).
    operationId: "createUpload",
    states: [
      {
        name: "a photo for the merchant",
        database: "answers",
        request: uploadRequest("photo"),
        cells: uploadCells(self(201), self(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: uploadRequest("replay"),
        cells: uploadCells(self(201), self(201)),
      },
      {
        // Anyone who answers requests there (an offer's actual item, T71): its sales clerk too.
        name: "a photo of an offer's actual item",
        database: "answers",
        request: uploadRequest("offer_photo"),
        cells: { ...uploadCells(self(201), self(201)), "seller.eligible_branch": self(201) },
      },
      {
        // Whoever may list a product there (M07; ADR-104): its sales clerk too.
        name: "a shop's own photo of a product",
        database: "answers",
        request: uploadRequest("product_photo"),
        cells: { ...uploadCells(self(201), self(201)), "seller.eligible_branch": self(201) },
      },
      {
        name: "a verification document",
        database: "answers",
        request: uploadRequest("document"),
        cells: uploadCells(self(201)),
      },
      {
        name: "a PDF named a photo",
        database: "answers",
        request: uploadRequest("pdf_photo"),
        cells: uploadCells(self(422, "INVALID_REQUEST"), self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: uploadRequest("keyless"),
        cells: uploadCells(self(422, "INVALID_REQUEST"), self(422, "INVALID_REQUEST")),
      },
      {
        name: "a photo for the competitor",
        database: "answers",
        request: uploadRequest("photo", (w) => w.shops.competitor),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // An upload's state, for its uploader alone, while they may still upload there (T7, T14).
    operationId: "getUpload",
    states: [
      {
        name: "the owner's pending photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).shops.uploads.owner }),
        cells: shopCells({ "staff.owner": self(200) }),
      },
      {
        name: "the owner's ready photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).shops.uploads.ownerReady }),
        cells: shopCells({ "staff.owner": self(200) }),
      },
      {
        name: "the owner's discarded photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).shops.uploads.ownerDiscarded }),
        cells: shopCells({}),
      },
      {
        name: "the manager's rejected photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).shops.uploads.manager }),
        cells: shopCells({ "staff.manager": self(200) }),
      },
      {
        name: "the revoked manager's photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).shops.uploads.revoked }),
        cells: shopCells({}),
      },
      {
        name: "an upload that doesn't exist",
        database: "answers",
        params: () => ({ upload_id: random("upl") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Where to put a recording for a product (M07; ADR-092; T7, T15, T20, T54): whoever may list one at the branch, by
    // the same receipt and the same signed address as an upload's.
    operationId: "createShopRecording",
    states: [
      {
        name: "a recording for the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: recordingRequest("fresh"),
        cells: proposerCells(self(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: recordingRequest("replay"),
        cells: proposerCells(self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: recordingRequest("keyless"),
        cells: proposerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a recording for the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: recordingRequest("fresh"),
        cells: shopCells({ "seller.competing_branch": self(201) }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: recordingRequest("fresh"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A recording's state, for whoever sent it, while they may still list a product at that branch (T7, T14); never an
    // address to hear it.
    operationId: "getShopRecordingUpload",
    states: [
      {
        name: "the manager's, not checked yet",
        database: "answers",
        params: soundAt((w) => w.details.waiting),
        cells: shopCells({ "staff.manager": self(200) }),
      },
      {
        name: "the owner's, checked, a product's since",
        database: "answers",
        params: soundAt((w) => w.details.own.recording),
        cells: shopCells({ "staff.owner": self(200) }),
      },
      {
        name: "the owner's, asked for at another branch",
        database: "answers",
        params: soundAt(
          (w) => w.details.own.recording,
          (w) => w.shops.otherBranch,
        ),
        cells: shopCells({}),
      },
      {
        name: "the revoked manager's",
        database: "answers",
        params: soundAt((w) => w.details.revoked),
        cells: shopCells({}),
      },
      {
        name: "the owner's photo, no recording",
        database: "answers",
        params: soundAt((w) => w.shops.uploads.ownerReady),
        cells: shopCells({}),
      },
      {
        name: "a recording that doesn't exist",
        database: "answers",
        params: soundAt(() => unknownId("upl")),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A shop's proposal of a missing product (M07; spec §6, §18; T20, T54): its receipt, the branch's
    // policy, the photos, the category; the answer the branch's (its note left out).
    operationId: "proposeVariant",
    states: [
      {
        name: "a missing product at the first branch",
        database: "answers",
        request: proposalRequest("fresh"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: proposalRequest("replay"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "used, by its model, barcode and attribute, with the shop's consent",
        database: "answers",
        request: proposalRequest("described"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "with a fresh catalog photo of the caller's own",
        database: "answers",
        request: proposalRequest("photo"),
        // The sales clerk may propose but not upload a photo (FQ35): no photo of theirs exists.
        cells: proposerCells(ofBranch(201), NOT_FOUND_PRO),
      },
      {
        name: "with a colleague's catalog photo",
        database: "answers",
        request: proposalRequest("colleague"),
        cells: proposerCells(NOT_FOUND_PRO),
      },
      {
        name: "with a photo attached to another proposal",
        database: "answers",
        request: proposalRequest("attached"),
        cells: proposerCells(NOT_FOUND_PRO),
      },
      {
        name: "a phone number in the product's name",
        database: "answers",
        request: proposalRequest("number"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown category",
        database: "answers",
        request: proposalRequest("category"),
        cells: proposerCells(NOT_FOUND_PRO),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: proposalRequest("keyless"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "at the second branch, where only the owner may propose",
        database: "answers",
        request: proposalRequest("fresh", AT_SECOND),
        cells: shopCells({ "staff.owner": ofBranch(201), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "at the competitor's branch",
        database: "answers",
        request: proposalRequest("fresh", AT_COMPETITOR),
        cells: shopCells({ "seller.competing_branch": ofBranch(201) }),
      },
      {
        // A suspended branch keeps its staff's rights; only its features are off (A14).
        name: "at the suspended branch, by its manager or the owner",
        database: "answers",
        request: proposalRequest("fresh", AT_SUSPENDED),
        cells: shopCells({ "staff.owner": ofBranch(201), "staff.suspended_branch": ofBranch(201) }),
      },
      {
        name: "at an unknown branch",
        database: "answers",
        request: proposalRequest("fresh", AT_UNKNOWN),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Public, about no one (T19): every role gets the same list.
    operationId: "listLocalities",
    states: [{ name: "the localities", database: "answers", cells: everyRole(everyone(200)) }],
  },
  {
    operationId: "listZones",
    states: [
      {
        name: "an open locality",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { locality_id: world.ids.listed } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a closed locality",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { locality_id: world.ids.closed } }),
        cells: everyRole(everyone(422, "LOCALITY_NOT_ACTIVE")),
      },
    ],
  },
  {
    operationId: "listCategories",
    states: [{ name: "the categories", database: "answers", cells: everyRole(everyone(200)) }],
  },
  {
    // Studio's: FORBIDDEN to the app's sessions, before anything is looked up; each Studio role the
    // operation names gets the overview.
    operationId: "getStudioOverview",
    states: [
      {
        // With the world's month past 80 %: S01's AI spending line for admin and finance, never support (FQ98), and
        // « Finances », with its payments to check, for the same two.
        name: "the overview",
        database: "answers",
        cells: {
          ...byKind(
            UNAUTHENTICATED,
            { status: 403, code: "FORBIDDEN", audience: "studio" },
            { status: 200, audience: "studio" },
          ),
          "studio.support": { status: 200, audience: "studio.support" },
        },
      },
    ],
  },
  {
    // What Mon Bro does by itself and hasn't done (spec §33): administrators alone, counts and times, and no name.
    operationId: "getStudioServiceHealth",
    states: [{ name: "something is late", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    // Every zone, the buyers' own included, to admin and support (S01); never who chose one.
    operationId: "listStudioLocalities",
    states: [
      {
        name: "the geography",
        database: "answers",
        cells: studioCells({ admin: studio(200), support: studio(200), finance: FORBIDDEN_STUDIO }),
      },
    ],
  },
  {
    operationId: "previewGeographyChange",
    states: [
      {
        name: "archiving an open zone",
        database: "answers",
        request: previewRequest("fresh"),
        cells: studioCells({ admin: studio(200), support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO }),
      },
      {
        name: "archiving the zone the shops' branches are in",
        database: "answers",
        request: previewRequest("shops"),
        cells: studioCells({ admin: studio(200), support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO }),
      },
      {
        name: "archiving an unknown zone",
        database: "answers",
        request: previewRequest("unknown"),
        cells: studioCells({ admin: studio(404, "NOT_FOUND"), support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO }),
      },
      {
        name: "opening an open zone",
        database: "answers",
        request: previewRequest("open"),
        cells: studioCells({
          admin: studio(422, "INVALID_REQUEST"),
          support: FORBIDDEN_STUDIO,
          finance: FORBIDDEN_STUDIO,
        }),
      },
    ],
  },
  {
    // The admin's command (T54): its receipt, the preview's owner and freshness, then the change.
    operationId: "applyGeographyChange",
    states: [
      {
        name: "the admin's own fresh preview",
        database: "answers",
        request: applyRequest("fresh"),
        cells: studioCells({ admin: studio(201), support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO }),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: applyRequest("replay"),
        cells: studioCells({ admin: studio(201), support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO }),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        request: applyRequest("mismatch"),
        cells: studioCells({
          admin: studio(409, "IDEMPOTENCY_MISMATCH"),
          support: FORBIDDEN_STUDIO,
          finance: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "a preview the geography moved past",
        database: "answers",
        request: applyRequest("moved"),
        cells: studioCells({
          admin: studio(409, "PREVIEW_STALE"),
          support: FORBIDDEN_STUDIO,
          finance: FORBIDDEN_STUDIO,
        }),
      },
      {
        name: "another operator's preview",
        database: "answers",
        request: applyRequest("foreign"),
        cells: studioCells({ admin: studio(404, "NOT_FOUND"), support: FORBIDDEN_STUDIO, finance: FORBIDDEN_STUDIO }),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: applyRequest("keyless"),
        cells: studioCells({
          admin: studio(422, "INVALID_REQUEST"),
          support: FORBIDDEN_STUDIO,
          finance: FORBIDDEN_STUDIO,
        }),
      },
    ],
  },
  {
    // The history, with each change's reason and operator, to admin and support.
    operationId: "listGeographyChanges",
    states: [
      {
        name: "the history",
        database: "answers",
        cells: studioCells({ admin: studio(200), support: studio(200), finance: FORBIDDEN_STUDIO }),
      },
    ],
  },
  {
    // Admin's decision (T54, T55): its receipt, the verification, the version, the state. Before the
    // dossier's reads, so they read the history it makes.
    operationId: "decideVerification",
    states: [
      {
        name: "an approval at the current version",
        database: "answers",
        params: dossierAt("approve"),
        request: decisionRequest("approve", "approve"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "an approval with the owner's verified name",
        database: "answers",
        params: dossierAt("named"),
        request: decisionRequest("named", "named"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a verification already decided",
        database: "answers",
        params: dossierAt("approve"),
        request: decisionRequest("approve", "reject"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a request for information, the same key and body again",
        database: "answers",
        params: dossierAt("replay"),
        request: decisionRequest("replay", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a decision at another version",
        database: "answers",
        params: dossierAt("review"),
        request: decisionRequest("review", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a restriction of all three activities",
        database: "answers",
        params: dossierAt("review"),
        request: decisionRequest("review", "everything"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a decision without If-Match",
        database: "answers",
        params: dossierAt("review"),
        request: decisionRequest("review", "unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: dossierAt("review"),
        request: decisionRequest("review", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The owner's verified name (S03; FQ129; T9, T54), admin's to write and to read. Before the dossier's reads, so
    // support's answer is read once there's one, and the reason of its correction.
    operationId: "recordVerifiedOwnerName",
    states: [
      {
        name: "an approved shop's, the first time",
        database: "answers",
        params: dossierAt("approve"),
        request: ownerNameRequest("approve"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a correction without its reason",
        database: "answers",
        params: dossierAt("approve"),
        request: ownerNameRequest("approve"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a correction with its reason",
        database: "answers",
        params: dossierAt("approve"),
        request: ownerNameRequest("approve", "corrected"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "at another version",
        database: "answers",
        params: dossierAt("approve"),
        request: ownerNameRequest("approve", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "without If-Match",
        database: "answers",
        params: dossierAt("approve"),
        request: ownerNameRequest("approve", "unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: dossierAt("approve"),
        request: ownerNameRequest("approve", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a shop not decided on",
        database: "answers",
        params: dossierAt("review"),
        request: ownerNameRequest("review"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown verification",
        database: "answers",
        params: () => ({ verification_id: unknownId("ver") }),
        request: ownerNameRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Admin's answer on an address's own check (S03; FQ146; T54, T55): its receipt, the check, the version, the state.
    // Before the reads, so they read the history it makes.
    operationId: "decideBranchCheck",
    states: [
      {
        name: "an approval at the current version",
        database: "answers",
        params: addressAt("approve"),
        request: addressDecision("approve", "approve"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "an address already answered",
        database: "answers",
        params: addressAt("approve"),
        request: addressDecision("approve", "reject"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a request for more, the same key and body again",
        database: "answers",
        params: addressAt("replay"),
        request: addressDecision("replay", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "an answer at another version",
        database: "answers",
        params: addressAt("review"),
        request: addressDecision("review", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "an answer without If-Match",
        database: "answers",
        params: addressAt("review"),
        request: addressDecision("review", "unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an answer without a key",
        database: "answers",
        params: addressAt("review"),
        request: addressDecision("review", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a branch judged with its shop's file",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: addressDecision("review", "approve"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // One address's own check (S03; FQ146): its photos' signed read URLs, its shop, the documents' facts, the note and
    // the history, to admin and support.
    operationId: "getStudioBranchCheck",
    states: [
      { name: "an address sent", database: "answers", params: addressAt("review"), cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "an address approved",
        database: "answers",
        params: addressAt("approve"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an address Studio asks about",
        database: "answers",
        params: addressAt("asked"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a branch judged with its shop's file",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The addresses with their own check (S03; FQ146): each with its shop's name, nothing of its owner.
    operationId: "listStudioBranchChecks",
    states: [
      { name: "those waiting for Studio", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "those Studio asked about, a page of one",
        database: "answers",
        request: () => Promise.resolve({ query: { state: "needs_information", limit: "1" } }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that names no sending",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("bck") } }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A dossier (S03): the merchant, its branches with their photos' signed read URLs, its documents'
    // facts, the history, to admin and support.
    operationId: "getStudioVerification",
    states: [
      {
        name: "a submitted dossier",
        database: "answers",
        params: dossierAt("review"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an approved dossier",
        database: "answers",
        params: dossierAt("approve"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a dossier approved with its owner's name",
        database: "answers",
        params: dossierAt("named"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a dossier Studio asked more of",
        database: "answers",
        params: dossierAt("replay"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown verification",
        database: "answers",
        params: () => ({ verification_id: unknownId("ver") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A document's contents (ADR-010; T13, T14): a signed read URL, minutes long, for admin alone,
    // with an audited reason; a photo isn't a document.
    operationId: "createDocumentReadUrl",
    states: [
      {
        name: "an identity document",
        database: "answers",
        params: (world) => ({ document_id: planted(world).shops.dossiers.review.identityDocument }),
        request: readRequest(),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a document sent with an address",
        database: "answers",
        params: (world) => ({ document_id: planted(world).shops.addresses.review.document }),
        request: readRequest(),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a branch document",
        database: "answers",
        params: (world) => ({ document_id: planted(world).shops.dossiers.review.branchDocument }),
        request: readRequest(),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a branch's photo",
        database: "answers",
        params: (world) => ({ document_id: planted(world).shops.uploads.photo }),
        request: readRequest(),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "an unknown document",
        database: "answers",
        params: () => ({ document_id: unknownId("upl") }),
        request: readRequest(),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Admin's decision on a proposal (S02; T54): its receipt, the proposal locked, its state, then the
    // variant. Before the reads, so they read what it decides. A match to a variant that isn't active
    // answers NOT_FOUND naming variant_id, which a guessed proposal's answer doesn't: the database
    // suite proves it (tests/src/catalog/studio.test.ts).
    operationId: "decideCatalogProposal",
    states: [
      {
        name: "an accept",
        database: "answers",
        params: proposalAt("accept"),
        request: catalogDecision("accept", "accept"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a proposal already decided",
        database: "answers",
        params: proposalAt("accept"),
        request: catalogDecision("accept", "reject"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a match to the active variant",
        database: "answers",
        params: proposalAt("match"),
        request: catalogDecision("match", "match"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a rejection, the same key and body again",
        database: "answers",
        params: proposalAt("replay"),
        request: catalogDecision("replay", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "an accept of a product the catalog holds",
        database: "answers",
        params: proposalAt("held"),
        request: catalogDecision("held", "accept"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        // Since slice 2d: a proposal waiting for the shop's answer isn't Studio's to decide.
        name: "a proposal waiting for the shop's answer",
        database: "answers",
        params: proposalAt("asked"),
        request: catalogDecision("asked", "reject"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: proposalAt("review"),
        request: catalogDecision("review", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown proposal",
        database: "answers",
        params: () => ({ proposal_id: unknownId("cpr") }),
        request: catalogDecision("review", "reject"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S02's queue: every shop's proposals, with its name, note and photos, to admin alone.
    operationId: "listStudioCatalogProposals",
    states: [
      { name: "the queue", database: "answers", cells: ADMIN_ONLY(studio(200)) },
      {
        name: "the proposals waiting for Studio",
        database: "answers",
        request: queried({ status: "submitted" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the rejected proposals",
        database: "answers",
        request: queried({ status: "rejected" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a cursor that isn't one of the queue's",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("cpr") } }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A proposal (S02): the shop's, its note, photos (signed read URLs), possible duplicates, the
    // decision and its operator, to admin alone.
    operationId: "getStudioCatalogProposal",
    states: [
      {
        name: "a proposal waiting, with a photo and a note",
        database: "answers",
        params: proposalAt("review"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a proposal of a product the catalog holds",
        database: "answers",
        params: proposalAt("held"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a proposal waiting for the shop's answer, with Studio's request and own note",
        database: "answers",
        params: proposalAt("asked"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "an accepted proposal",
        database: "answers",
        params: proposalAt("accept"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a matched proposal",
        database: "answers",
        params: proposalAt("match"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a rejected proposal",
        database: "answers",
        params: proposalAt("rejected"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the competitor's proposal",
        database: "answers",
        params: proposalAt("competitor"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "an unknown proposal",
        database: "answers",
        params: () => ({ proposal_id: unknownId("cpr") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A merchant's proposals (M07), each branch's to those who read that branch (T20): the second
    // branch's cashier reads its own alone, the first branch's staff theirs; the competitor's, its
    // own. After S02's decisions, so its answers carry the accepted and matched variants.
    operationId: "listCatalogProposals",
    states: [
      {
        name: "the merchant's proposals",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        cells: shopCells(Object.fromEntries(MERCHANT_STAFF.map((role) => [role, ofBranch(200)]))),
      },
      {
        name: "a page of one",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: queried({ limit: "1" }),
        cells: shopCells(Object.fromEntries(MERCHANT_STAFF.map((role) => [role, ofBranch(200)]))),
      },
      {
        name: "a cursor at the first branch, which the second branch's cashier doesn't read",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).catalog.proposals.review } }),
        cells: shopCells({
          ...Object.fromEntries(FIRST_BRANCH_STAFF.map((role) => [role, ofBranch(200)])),
          "cashier.other_branch": ofBranch(422, "INVALID_REQUEST"),
          "staff.suspended_branch": ofBranch(422, "INVALID_REQUEST"),
        }),
      },
      {
        name: "a cursor at the second branch, which the first branch's staff don't read",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).catalog.proposals.rejected } }),
        cells: shopCells({
          ...Object.fromEntries(FIRST_BRANCH_STAFF.map((role) => [role, ofBranch(422, "INVALID_REQUEST")])),
          "staff.owner": ofBranch(200),
          "cashier.other_branch": ofBranch(200),
          "staff.suspended_branch": ofBranch(422, "INVALID_REQUEST"),
        }),
      },
      {
        name: "a cursor that isn't one of the merchant's proposals",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: () => Promise.resolve({ query: { cursor: random("cpr") } }),
        cells: shopCells(Object.fromEntries(MERCHANT_STAFF.map((role) => [role, ofBranch(422, "INVALID_REQUEST")]))),
      },
      {
        // Since slice 2d: by branch, each branch's to those who read it (T20); another merchant's branch
        // as a branch the caller doesn't read.
        name: "the first branch's proposals",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: ({ world }) => Promise.resolve({ query: { branch_id: planted(world).shops.branch } }),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "the competitor's branch, under the merchant",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: ({ world }) => Promise.resolve({ query: { branch_id: planted(world).shops.competitorBranch } }),
        cells: shopCells({}),
      },
      {
        name: "those waiting for the shop's answer",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: queried({ status: "needs_information" }),
        cells: shopCells(Object.fromEntries(MERCHANT_STAFF.map((role) => [role, ofBranch(200)]))),
      },
      {
        name: "the competitor's proposals, one Studio groups with the merchant's",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "an unknown merchant",
        database: "answers",
        params: () => ({ merchant_id: unknownId("mer") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Studio's decision on a shop's proposal (S02; cat §6.1, §6.2; T54), admin's alone: the receipt,
    // the proposal locked, `If-Match`, its state, then the entry named. An approval with the shop's
    // consent registers the variant at its branch, and the answer says so. Before the shop's commands
    // and reads, so they read what it decides. An entry that isn't a published variant answers
    // INVALID_REQUEST naming entry_id, after the proposal is found.
    operationId: "decideCatalogSubmission",
    states: [
      {
        name: "an approval with the shop's consent, which registers it",
        database: "answers",
        params: proposalAt("consented"),
        request: submissionDecision("consented", "approve"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a proposal already decided",
        database: "answers",
        params: proposalAt("consented"),
        request: submissionDecision("consented", "reject"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a request for information",
        database: "answers",
        params: proposalAt("withdraw"),
        request: submissionDecision("withdraw", "request"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a proposal waiting for the shop's answer",
        database: "answers",
        params: proposalAt("asked"),
        request: submissionDecision("asked", "request"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a rejection, the same key and body again",
        database: "answers",
        params: proposalAt("refuse"),
        request: submissionDecision("refuse", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a version the proposal hasn't reached",
        database: "answers",
        params: proposalAt("review"),
        request: submissionDecision("review", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: proposalAt("review"),
        request: submissionDecision("review", "unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an approval naming a family",
        database: "answers",
        params: proposalAt("review"),
        request: submissionDecision("review", "family"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: proposalAt("review"),
        request: submissionDecision("review", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown proposal",
        database: "answers",
        params: () => ({ proposal_id: unknownId("cpr") }),
        request: submissionDecision("review", "reject"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The shop's answer to Studio's request (M07; cat §6.1; T20, T54): staff at the proposal's branch
    // holding a catalog task (FQ41); its cashier and finance, who hold none, FORBIDDEN; anyone else
    // NOT_FOUND, as for a missing proposal (T7). Each who may answer finds it waiting for them: the
    // admin asks again after an earlier cell's answer (`answerRequest`).
    operationId: "answerCatalogProposal",
    states: [
      {
        name: "an answer with the product described again",
        database: "answers",
        params: proposalAt("asked"),
        request: answerRequest("asked", "fresh"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: proposalAt("asked"),
        request: answerRequest("asked", "replay"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "a version the proposal hasn't reached",
        database: "answers",
        params: proposalAt("asked"),
        request: answerRequest("asked", "stale"),
        cells: proposerCells(ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: proposalAt("asked"),
        request: answerRequest("asked", "unmatched"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: proposalAt("asked"),
        request: answerRequest("asked", "keyless"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a proposal waiting for Studio",
        database: "answers",
        params: proposalAt("review"),
        request: answerRequest("review", "as_is"),
        cells: proposerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the rejected proposal at the second branch, where only the owner may answer",
        database: "answers",
        params: proposalAt("rejected"),
        request: answerRequest("rejected", "as_is"),
        cells: shopCells({ "staff.owner": ofBranch(409, "STATE_CONFLICT"), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the competitor's proposal",
        database: "answers",
        params: proposalAt("competitor"),
        request: answerRequest("competitor", "as_is"),
        cells: shopCells({ "seller.competing_branch": ofBranch(409, "STATE_CONFLICT") }),
      },
      {
        name: "the proposal waiting for an answer, named from the second branch (T20)",
        database: "answers",
        params: proposalAt("asked"),
        request: answerRequest("asked", "elsewhere"),
        cells: shopCells({}),
      },
      {
        name: "an unknown proposal",
        database: "answers",
        params: () => ({ proposal_id: unknownId("cpr") }),
        request: answerRequest("review", "as_is"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A withdrawal (M07; cat §6.1; T54): who may answer may withdraw. Final, and a state's path names
    // one proposal for every cell, so the first who may, in the matrix's order of roles, withdraws it,
    // and the others after them find it withdrawn (STATE_CONFLICT); the database suite proves each
    // may (tests/src/catalog/submissions.test.ts).
    operationId: "withdrawCatalogProposal",
    states: [
      {
        name: "a proposal waiting for the shop's answer",
        database: "answers",
        params: proposalAt("withdraw"),
        request: withdrawalRequest("withdraw", "current"),
        cells: { ...proposerCells(ofBranch(409, "STATE_CONFLICT")), [FIRST_PROPOSER]: ofBranch(201) },
      },
      {
        name: "a version the proposal hasn't reached",
        database: "answers",
        params: proposalAt("withdraw"),
        request: withdrawalRequest("withdraw", "stale"),
        cells: proposerCells(ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: proposalAt("withdraw"),
        request: withdrawalRequest("withdraw", "unmatched"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: proposalAt("withdraw"),
        request: withdrawalRequest("withdraw", "keyless"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the rejected proposal at the second branch, where only the owner may withdraw",
        database: "answers",
        params: proposalAt("rejected"),
        request: withdrawalRequest("rejected", "current"),
        cells: shopCells({ "staff.owner": ofBranch(409, "STATE_CONFLICT"), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "a proposal waiting for Studio, named from the second branch (T20)",
        database: "answers",
        params: proposalAt("review"),
        request: withdrawalRequest("review", "elsewhere"),
        cells: shopCells({}),
      },
      {
        name: "an unknown proposal",
        database: "answers",
        params: () => ({ proposal_id: unknownId("cpr") }),
        request: withdrawalRequest("review", "current"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // S02's queue of missing products (cat §6; FQ54, FQ55), admin's alone: shops' proposals with their
    // merchant and branch, buyers' suggestions by id alone, each with its duplicate group's count
    // across both (the world's `twin` beside the shops' proposals of the catalog's product).
    operationId: "listStudioCatalogSubmissions",
    states: [
      { name: "the queue", database: "answers", cells: ADMIN_ONLY(studio(200)) },
      {
        name: "the shops' proposals",
        database: "answers",
        request: queried({ source: "shop" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the buyers' suggestions",
        database: "answers",
        request: queried({ source: "buyer" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "those waiting for an answer",
        database: "answers",
        request: queried({ status: "needs_information" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a page of one",
        database: "answers",
        request: queried({ limit: "1" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a cursor that isn't one of the queue's",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("cpr") } }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One proposal (M07 / Ma proposition; cat §6.1, §6.2; T20): the staff of the branch it came from
    // (the owner, every branch's); anyone else NOT_FOUND (T7). Last of the proposals' rows, so it reads
    // what the decisions, answers and withdrawals made: Studio's requests by message alone, never
    // Studio's own note or operator, and what an approval registered.
    operationId: "getCatalogProposal",
    states: [
      {
        name: "the proposal to read, with a photo",
        database: "answers",
        params: proposalAt("review"),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "a proposal answered after Studio's requests",
        database: "answers",
        params: proposalAt("asked"),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "a proposal approved and registered with the shop's consent",
        database: "answers",
        params: proposalAt("consented"),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "a proposal Studio groups with a competitor's",
        database: "answers",
        params: proposalAt("held"),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "the competitor's proposal in that group",
        database: "answers",
        params: proposalAt("rival"),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "an accepted proposal",
        database: "answers",
        params: proposalAt("accept"),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "a withdrawn proposal",
        database: "answers",
        params: proposalAt("withdraw"),
        cells: FIRST_READS(ofBranch(200)),
      },
      {
        name: "the rejected proposal at the second branch",
        database: "answers",
        params: proposalAt("rejected"),
        cells: shopCells(Object.fromEntries(SECOND_BRANCH_STAFF.map((role) => [role, ofBranch(200)]))),
      },
      {
        name: "the competitor's proposal",
        database: "answers",
        params: proposalAt("competitor"),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "an unknown proposal",
        database: "answers",
        params: () => ({ proposal_id: unknownId("cpr") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A buyer's suggestion of a product the catalog lacks (B06; cat §6.3; FQ55; T54): any account signed
    // in to the app, its own (a staff member suggests as a buyer). Nothing reaches any shop; an email
    // address or a messaging link in its text is refused, a number kept as written (FQ80).
    operationId: "suggestCatalogProduct",
    states: [
      {
        name: "a suggestion in a category",
        database: "answers",
        request: suggestionRequest("fresh"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "a suggestion made in Le Prix du Jour",
        database: "answers",
        request: suggestionRequest("priced"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: suggestionRequest("replay"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key with another product",
        database: "answers",
        request: suggestionRequest("mismatch"),
        cells: byKind(UNAUTHENTICATED, self(409, "IDEMPOTENCY_MISMATCH"), UNAUTHENTICATED),
      },
      {
        name: "a suggestion without a category",
        database: "answers",
        request: suggestionRequest("uncategorized"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "an email address in the product's name",
        database: "answers",
        request: suggestionRequest("email"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "a phone number in its details, kept as written",
        database: "answers",
        request: suggestionRequest("number"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "an unknown category",
        database: "answers",
        request: suggestionRequest("category"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: suggestionRequest("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Studio's decision on a buyer's suggestion (S02; cat §6.3; T54), admin's alone: support and finance
    // FORBIDDEN before anything is looked up. Before the buyer's answers, which find `asked` as this
    // row leaves it.
    operationId: "decideCatalogSuggestion",
    states: [
      {
        name: "a resolution to a published family",
        database: "answers",
        params: suggestionAt("resolve"),
        request: suggestionDecision("resolve", "resolve"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a suggestion already decided",
        database: "answers",
        params: suggestionAt("resolve"),
        request: suggestionDecision("resolve", "reject"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a request for information",
        database: "answers",
        params: suggestionAt("request"),
        request: suggestionDecision("request", "request"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a suggestion waiting for the buyer's answer",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionDecision("asked", "request"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a rejection, the same key and body again",
        database: "answers",
        params: suggestionAt("refuse"),
        request: suggestionDecision("refuse", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a version the suggestion hasn't reached",
        database: "answers",
        params: suggestionAt("review"),
        request: suggestionDecision("review", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: suggestionAt("review"),
        request: suggestionDecision("review", "unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a resolution to a family never published",
        database: "answers",
        params: suggestionAt("review"),
        request: suggestionDecision("review", "unpublished"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: suggestionAt("review"),
        request: suggestionDecision("review", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown suggestion",
        database: "answers",
        params: () => ({ suggestion_id: unknownId("csg") }),
        request: suggestionDecision("review", "reject"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The buyer's answer to Studio's request (B08; cat §6.3; T54): its buyer alone; anyone else
    // NOT_FOUND, as for a missing suggestion (T7). The admin asks again after an earlier cell's answer
    // (`suggestionAnswer`).
    operationId: "answerCatalogSuggestion",
    states: [
      {
        name: "an answer with the product suggested again",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionAnswer("asked", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionAnswer("asked", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a messaging link in the answer",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionAnswer("asked", "link"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a version the suggestion hasn't reached",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionAnswer("asked", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionAnswer("asked", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: suggestionAt("asked"),
        request: suggestionAnswer("asked", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a suggestion waiting for Studio",
        database: "answers",
        params: suggestionAt("review"),
        request: suggestionAnswer("review", "as_is"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's suggestion",
        database: "answers",
        params: suggestionAt("other"),
        request: suggestionAnswer("other", "as_is"),
        cells: buyerCells(NOT_FOUND_SELF, self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown suggestion",
        database: "answers",
        params: () => ({ suggestion_id: unknownId("csg") }),
        request: suggestionAnswer("review", "as_is"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The caller's own suggestions (B08), newest first: each account's own, never another's; a cursor
    // among another's refused as no cursor at all.
    operationId: "listMyCatalogSuggestions",
    states: [
      {
        name: "each caller's own",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "the rejected ones",
        database: "answers",
        request: queried({ status: "rejected" }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a page of one",
        database: "answers",
        request: queried({ limit: "1" }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor among the other buyer's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).suggestions.other } }),
        cells: { ...byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED), "buyer.other": self(200) },
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: random("csg") }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // One suggestion (B08): its buyer alone; anyone else NOT_FOUND (T7). After the decisions and the
    // answers, so it reads what they made: Studio's requests by message alone, never Studio's own note
    // or operator, and the entry a resolution named, as the catalog shows it.
    operationId: "getMyCatalogSuggestion",
    states: [
      {
        name: "a suggestion waiting for Studio, with a brand and details",
        database: "answers",
        params: suggestionAt("review"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a suggestion answered after Studio's requests",
        database: "answers",
        params: suggestionAt("asked"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a suggestion Studio asked about",
        database: "answers",
        params: suggestionAt("request"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a suggestion Studio resolved",
        database: "answers",
        params: suggestionAt("resolve"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a resolved suggestion",
        database: "answers",
        params: suggestionAt("resolved"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a rejected suggestion",
        database: "answers",
        params: suggestionAt("rejected"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's suggestion",
        database: "answers",
        params: suggestionAt("other"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "an unknown suggestion",
        database: "answers",
        params: () => ({ suggestion_id: unknownId("csg") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // One suggestion as Studio reviews it (S02; cat §6.2, §6.3), admin's alone, by its id alone: never
    // its buyer's name, number or account (T13). Its duplicate group names the shops' proposals of the
    // catalog's product beside `twin`.
    operationId: "getStudioCatalogSuggestion",
    states: [
      {
        name: "a suggestion waiting, with a brand and details",
        database: "answers",
        params: suggestionAt("review"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a suggestion answered after Studio's requests, with Studio's own notes",
        database: "answers",
        params: suggestionAt("asked"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a suggestion grouped with the shops' proposals",
        database: "answers",
        params: suggestionAt("twin"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a suggestion without a category",
        database: "answers",
        params: suggestionAt("other"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a resolved suggestion",
        database: "answers",
        params: suggestionAt("resolved"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a rejected suggestion",
        database: "answers",
        params: suggestionAt("rejected"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "an unknown suggestion",
        database: "answers",
        params: () => ({ suggestion_id: unknownId("csg") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Any variant of the shared catalog, merged or archived too (spec §6, §26; T19): public, about no one.
    operationId: "getVariant",
    states: [
      {
        name: "an active variant",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).catalog.variant }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a variant merged into another",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).catalog.merged }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "an unknown variant",
        database: "answers",
        params: () => ({ variant_id: unknownId("var") }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Mes produits (M07; cat §5.1; T20): the branch's own staff, each registration with its variant's
    // card; a registration's id and time are its branch's staff's alone (world.ts plantRegistrations).
    operationId: "listBranchProducts",
    states: [
      {
        name: "the first branch's products",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the available ones, a page of one",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: queried({ availability: "available", limit: "1" }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        // Its prices are open: their amounts, times and ends are its sales clerk's to read here (world.ts plantPrices).
        name: "the requests place's products, with their prices",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "a cursor at the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).registrations.competitor } }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the competitor's products",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: stockReaders(["seller.competing_branch"], ofBranch(200)),
      },
      {
        name: "the suspended branch's products, none",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: stockReaders(SUSPENDED_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // One product for its page (M07; ADR-090; T7, T20): the branch's own staff, with its count; its price for those
    // who hold `confirm_prices` there. At the requests place, whose prices are open, its sales clerk reads the one that
    // counts and the one that expired; at the others, whose prices reach no buyer, nobody reads any.
    operationId: "getBranchProduct",
    states: [
      {
        name: "a product of the first branch's",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, variant_id: planted(world).catalog.variant }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the requests place's, whose price counts",
        database: "answers",
        params: (world) => ({ ...leadAt("place")(world), variant_id: planted(world).dailyPacks.counted }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "the requests place's, whose price expired",
        database: "answers",
        params: (world) => ({ ...leadAt("place")(world), variant_id: planted(world).dailyPacks.shown }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "a product the competitor's branch lists",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.competitorBranch,
          variant_id: planted(world).catalog.variant,
        }),
        cells: stockReaders(["seller.competing_branch"], ofBranch(200)),
      },
      {
        name: "a pack the suspended branch doesn't list",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.suspendedBranch,
          variant_id: planted(world).dailyPacks.lacking,
        }),
        cells: stockReaders(SUSPENDED_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "a family, which no shop lists",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, variant_id: planted(world).entries.family }),
        cells: shopCells({}),
      },
      {
        name: "a draft Studio saved",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, variant_id: planted(world).entries.draft }),
        cells: shopCells({}),
      },
      {
        name: "an unknown product",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, variant_id: unknownId("var") }),
        cells: shopCells({}),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: (world) => ({ branch_id: unknownId("brn"), variant_id: planted(world).catalog.variant }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A batch of registrations (M07; cat §5.2, §12.1; T20, T54): whoever holds a catalog task at the
    // branch (the owner, a manager, a sales clerk: decide.ts `catalog.register`); its cashier and
    // finance FORBIDDEN; anyone else NOT_FOUND. Each row registered, unchanged or rejected.
    operationId: "registerBranchProducts",
    states: [
      {
        name: "a batch at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: registrationBatch("fresh", (w) => w.shops.branch),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: registrationBatch("replay", (w) => w.shops.branch),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "a batch without a key",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: registrationBatch("keyless", (w) => w.shops.branch),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a batch at the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: registrationBatch("fresh", (w) => w.shops.competitorBranch),
        cells: shopCells({ "seller.competing_branch": ofBranch(201) }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: registrationBatch("fresh", () => unknownId("brn")),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A batch of changes (M07; cat §5.2, §5.3; T7, T20, T54): the same people; a registration that
    // isn't the branch's answers the batch as none, naming `changes`.
    operationId: "updateBranchProducts",
    states: [
      {
        name: "a confirmation at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: changeBatch("confirm", "first"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "a version the registration hasn't reached",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: changeBatch("stale", "first"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "the competitor's registration named at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: changeBatch("confirm", "competitor"),
        cells: proposerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "a batch without a key",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: changeBatch("keyless", "first"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a confirmation at the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: changeBatch("confirm", "competitor"),
        cells: shopCells({ "seller.competing_branch": ofBranch(201) }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: changeBatch("confirm", "first"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // The prices asked of a shop (M09; spec §6; T7, T8, T10, T20, T65; FQ48): whoever holds `confirm_prices` there,
    // one row for each pack the predicate admits the branch for; each buyer by their question's id and time alone.
    // The first branch's merchant isn't approved and the rival's may not show prices, so theirs hold none, though
    // both registered the pack. This row and the six after it come before confirmBranchPrices, whose cells confirm
    // the pack asked about: asked then, its price would count.
    operationId: "listBranchPriceInquiries",
    states: [
      {
        name: "the requests place's, two buyers' questions and others'",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "the rival's, its prices not permitted: none",
        database: "answers",
        params: leadAt("rival"),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "the first branch's, its merchant not approved, asked in its zone: none",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: proposerCells(ofBranch(200)),
      },
      // Each catalog seller role's branch, one term short of the pack asked about in its zone (TECH-DESIGN section 9;
      // T65; CAT-01 to CAT-03): it lists none. `seller.eligibility_lost`'s may still show prices, and lists it.
      ...CATALOG_SELLERS.map((role): State => ({
        name: `${role}'s branch`,
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.sellers[role] }),
        cells: shopCells({ [role]: ofBranch(200) }),
      })),
      {
        name: "a page of one, after a place in the list",
        database: "answers",
        params: leadAt("place"),
        request: ({ world }) =>
          Promise.resolve({ query: { limit: "1", cursor: `0:1:${planted(world).dailyPacks.lacking}` } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "a cursor that names a question",
        database: "answers",
        params: leadAt("place"),
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).inquiries.owners } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A private answer (M09; spec §6; T7, T10, T11, T20, T54, T65): the same people, to a question the predicate
    // admits their branch to. Its amount is its shop's, and its buyer's in their own reads.
    operationId: "answerPriceInquiry",
    states: [
      {
        name: "a first answer",
        database: "answers",
        params: askedAt((inquiries) => inquiries.waiting.fresh),
        request: privateAnswer((inquiries) => inquiries.waiting.fresh, "fresh"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: askedAt((inquiries) => inquiries.waiting.replay),
        request: privateAnswer((inquiries) => inquiries.waiting.replay, "replay"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "the same key at another amount",
        database: "answers",
        params: askedAt((inquiries) => inquiries.waiting.mismatch),
        request: privateAnswer((inquiries) => inquiries.waiting.mismatch, "mismatch"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(409, "IDEMPOTENCY_MISMATCH") }),
      },
      {
        name: "a version the answer hasn't reached",
        database: "answers",
        params: askedAt((inquiries) => inquiries.waiting.refused),
        request: privateAnswer((inquiries) => inquiries.waiting.refused, "stale", []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(409, "VERSION_CONFLICT") }),
      },
      {
        name: "a question whose 24 hours have passed",
        database: "answers",
        params: askedAt((inquiries) => inquiries.ended),
        request: privateAnswer((inquiries) => inquiries.ended, "fresh", []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(409, "STATE_CONFLICT") }),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: askedAt((inquiries) => inquiries.waiting.refused),
        request: privateAnswer((inquiries) => inquiries.waiting.refused, "keyless", []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "the owning buyer's question, at the rival's branch, no longer admitted though it answered",
        database: "answers",
        params: askedAt((inquiries) => inquiries.owners, "rival"),
        request: privateAnswer((inquiries) => inquiries.owners, "fresh", []),
        cells: shopCells({}),
      },
      {
        name: "the owning buyer's question, at the first branch, never asked",
        database: "answers",
        params: askedAt((inquiries) => inquiries.owners, "first"),
        request: privateAnswer((inquiries) => inquiries.owners, "fresh", []),
        cells: proposerCells(NOT_FOUND_PRO),
      },
      {
        name: "a question of a pack the place never registered",
        database: "answers",
        params: askedAt((inquiries) => inquiries.unheld),
        request: privateAnswer((inquiries) => inquiries.unheld, "fresh", []),
        cells: shopCells({}),
      },
      {
        name: "a key used already, on a question it may not see",
        database: "answers",
        params: askedAt((inquiries) => inquiries.unheld),
        request: privateAnswer((inquiries) => inquiries.waiting.reused, "replay"),
        cells: shopCells({}),
      },
      // Where the pack is asked about, at each branch one term short of it.
      ...CATALOG_SELLERS.filter((role) => role !== "seller.eligibility_lost").map((role): State => ({
        name: `the pack its zone asks about, at ${role}'s branch`,
        database: "answers",
        params: (world) => {
          const w = planted(world);
          return { branch_id: w.requests.sellers[role], inquiry_id: w.inquiries.taken };
        },
        request: privateAnswer((inquiries) => inquiries.taken, "fresh", []),
        cells: shopCells({}),
      })),
      {
        name: "no Idempotency-Key, on a question it may not see",
        database: "answers",
        params: askedAt((inquiries) => inquiries.unheld),
        request: privateAnswer((inquiries) => inquiries.unheld, "keyless", []),
        cells: shopCells({}),
      },
      {
        name: "an unknown question",
        database: "answers",
        params: askedAt(() => unknownId("piq")),
        request: privateAnswer(() => unknownId("piq"), "fresh", []),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Taking an answer back (M09; T7, T54): its branch's own alone, with a key and If-Match; another's NOT_FOUND
    // before either is read. A shop that may no longer show prices still takes its own back.
    operationId: "withdrawPriceAnswer",
    states: [
      {
        name: "an answer that holds",
        database: "answers",
        params: answerAt("withdrawing"),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"1"' } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "the rival's own, its prices no longer permitted",
        database: "answers",
        params: answerAt("rivalsWithdrawing", "rival"),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"1"' } }),
        cells: shopCells({ "seller.competing_branch": ofBranch(201) }),
      },
      {
        name: "a version the answer hasn't reached",
        database: "answers",
        params: answerAt("held"),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"5"' } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(409, "VERSION_CONFLICT") }),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: answerAt("held"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: answerAt("held"),
        request: () => Promise.resolve({ headers: { "if-match": '"1"' } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "one taken back already",
        database: "answers",
        params: answerAt("taken"),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"2"' } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(409, "STATE_CONFLICT") }),
      },
      {
        name: "the rival's answer, at the place's branch",
        database: "answers",
        params: answerAt("rivals"),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"1"' } }),
        cells: shopCells({}),
      },
      {
        name: "the place's answer, at the first branch",
        database: "answers",
        params: answerAt("held", "first"),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"1"' } }),
        cells: proposerCells(NOT_FOUND_PRO),
      },
      {
        name: "an unknown answer",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, answer_id: unknownId("pra") }),
        request: () => Promise.resolve({ headers: { ...keyed(false).headers, "if-match": '"1"' } }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // How many shops a price would be asked of (B11 / Aucun prix; T65, T73): any account signed in to the app, a
    // count alone, limited with asking. Studio's sessions don't call the app's operations.
    operationId: "countPriceInquiryShops",
    states: [
      {
        name: "the pack followed, in the requests place's zone and the first branch's",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: {
              variant_id: planted(world).dailyPacks.shown,
              zone_ids: [planted(world).requests.zone, world.ids.zone],
            },
          }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a pack never published",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: { variant_id: planted(world).entries.unpublished, zone_ids: [planted(world).requests.zone] },
          }),
        cells: byKind(UNAUTHENTICATED, self(409, "NOT_FOLLOWED"), UNAUTHENTICATED),
      },
      {
        name: "an archived zone",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: { variant_id: planted(world).dailyPacks.shown, zone_ids: [planted(world).shops.archived] },
          }),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "past the account's 60 in 10 minutes",
        database: "answers",
        request: async ({ world, role }) => {
          if (isPerson(role)) await planted(world).readLimit(role, 60, "price_inquiries");
          return {
            body: { variant_id: planted(world).dailyPacks.shown, zone_ids: [planted(world).requests.zone] },
          };
        },
        cells: byKind(UNAUTHENTICATED, self(429, "RATE_LIMITED"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Asking a price (B12; spec §6; T8, T11, T54, T65): any account signed in to the app asks its own question. The
    // two buyers' are open already, so theirs answer again, with the private answers each holds.
    operationId: "createPriceInquiry",
    states: [
      {
        name: "the pack whose price has expired, in the requests place's zone",
        database: "answers",
        request: async (context) => {
          // countPriceInquiryShops' last state left each account at the limit asking shares.
          if (isPerson(context.role)) await planted(context.world).readLimit(context.role, 0, "price_inquiries");
          return priceQuestion("fresh")(context);
        },
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: priceQuestion("replay"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key with other zones",
        database: "answers",
        request: priceQuestion("mismatch"),
        cells: byKind(UNAUTHENTICATED, self(409, "IDEMPOTENCY_MISMATCH"), UNAUTHENTICATED),
      },
      {
        name: "a pack whose price counts there",
        database: "answers",
        request: priceQuestion("priced"),
        cells: byKind(UNAUTHENTICATED, self(409, "STATE_CONFLICT"), UNAUTHENTICATED),
      },
      {
        name: "a pack Studio doesn't follow",
        database: "answers",
        request: priceQuestion("unfollowed"),
        cells: byKind(UNAUTHENTICATED, self(409, "NOT_FOLLOWED"), UNAUTHENTICATED),
      },
      {
        name: "a zone where no shop is admitted",
        database: "answers",
        request: priceQuestion("nobody"),
        cells: byKind(UNAUTHENTICATED, self(409, "NO_ELIGIBLE_BRANCH"), UNAUTHENTICATED),
      },
      {
        name: "with an archived zone",
        database: "answers",
        request: priceQuestion("archived"),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: priceQuestion("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // The prices the caller asked for (B08): each account's own, never another's, whatever the pack or the cursor.
    operationId: "listMyPriceInquiries",
    states: [
      {
        name: "each caller's own",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "of one pack",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { variant_id: planted(world).dailyPacks.shown } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "after the owning buyer's question",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { cursor: `99999999999999999:${planted(world).inquiries.owners}` } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that is a question's id",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).inquiries.owners } }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A price asked for (B12; T7, T8, T11): its buyer alone, with the private answers they hold; anyone else, the
    // shops that answered it included, NOT_FOUND, as for a missing one.
    operationId: "getPriceInquiry",
    states: [
      {
        name: "the owning buyer's, two shops' answers held, the rival's no longer standing",
        database: "answers",
        params: inquiryAt("owners"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's, ended",
        database: "answers",
        params: inquiryAt("ended"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's whose answer was taken back",
        database: "answers",
        params: inquiryAt("taken"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's",
        database: "answers",
        params: inquiryAt("others"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "the other buyer's, of a pack nobody there registered",
        database: "answers",
        params: inquiryAt("unheld"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "an unknown one",
        database: "answers",
        params: () => ({ inquiry_id: unknownId("piq") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // What the caller keeps (B26; T7, T16): each account's own, never another's; a price outside their zones not shown,
    // and a shop whose page isn't published left out.
    operationId: "listMyFavourites",
    states: [
      { name: "each caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
      {
        name: "whether they keep one pack",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { variant_id: planted(world).dailyPacks.counted } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "whether they keep one shop",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { public_id: planted(world).requests.storefront.publicId } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "the shops they follow alone (ADR-099)",
        database: "answers",
        request: queried({ type: "shop" }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "whether they keep one whose page isn't published",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { public_id: planted(world).shops.publicIds.branch } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "those kept before the owning buyer's pack",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).favourites.cursor } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that is a favourite's id",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).favourites.shop } }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Actualités (ADR-099; T7, T16): what the shops each account follows did, never another's follows; a shop whose page
    // isn't published, or that takes no buyers, left out.
    operationId: "listMyShopNews",
    states: [
      { name: "each caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
      {
        name: "those before one",
        database: "answers",
        request: queried({ cursor: `1:snw_${"0".repeat(32)}` }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that is a favourite's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).favourites.cursor } }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Mes économies (B27; T7, T45): each account's own purchases and total, never another's.
    operationId: "getMySavings",
    states: [
      { name: "each caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
      {
        name: "those collected before the owning buyer's purchase",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).savings.purchase } }),
        cells: {
          ...byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
          "buyer.owner": self(200),
        },
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not a place" }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Keeping a pack or a shop (B26; T7, T16, T54): any account signed in to the app, for itself.
    operationId: "saveFavourite",
    states: [
      {
        name: "a pack followed since",
        database: "answers",
        request: newFavourite("fresh"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: newFavourite("replay"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key for another pack",
        database: "answers",
        request: newFavourite("mismatch"),
        cells: byKind(UNAUTHENTICATED, self(409, "IDEMPOTENCY_MISMATCH"), UNAUTHENTICATED),
      },
      {
        name: "the pack whose price counts, which the owning buyer keeps already",
        database: "answers",
        request: newFavourite("priced"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the requests place's shop",
        database: "answers",
        request: newFavourite("shop"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "a shop whose page isn't published",
        database: "answers",
        request: newFavourite("hidden"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "a pack Studio doesn't follow",
        database: "answers",
        request: newFavourite("unfollowed"),
        cells: byKind(UNAUTHENTICATED, self(409, "NOT_FOLLOWED"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: newFavourite("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Removing a favourite (B26; T7): its buyer alone; removed already, NOT_FOUND to them too.
    operationId: "removeFavourite",
    states: [
      {
        name: "the owning buyer's",
        database: "answers",
        params: favouriteAt("removing"),
        cells: buyerCells(self(204)),
      },
      {
        name: "the same, removed already",
        database: "answers",
        params: favouriteAt("removing"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the other buyer's",
        database: "answers",
        params: favouriteAt("others"),
        cells: buyerCells(NOT_FOUND_SELF, self(204)),
      },
      {
        name: "another account's of the requests place's shop, still there for every role",
        database: "answers",
        params: favouriteAt("nobodys"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The prices the caller waits for (B25; T7, T8; A12): each account's own, never another's. The one that counts
    // reaches the owning buyer's; the hidden and expired ones under the other buyer's target don't show.
    operationId: "listMyPriceAlerts",
    states: [
      { name: "each caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
    ],
  },
  {
    // Waiting for a price (B25; spec §20; T8, T54): any account signed in to the app, for itself.
    operationId: "createPriceAlert",
    states: [
      {
        name: "on a pack followed since",
        database: "answers",
        request: newAlert("fresh"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: newAlert("replay"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key at another target",
        database: "answers",
        request: newAlert("mismatch"),
        cells: byKind(UNAUTHENTICATED, self(409, "IDEMPOTENCY_MISMATCH"), UNAUTHENTICATED),
      },
      {
        // The owning buyer waits for it already; for anyone else, the price there reaches it at once.
        name: "on the pack whose price counts",
        database: "answers",
        request: newAlert("priced"),
        cells: {
          ...byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
          "buyer.owner": self(409, "STATE_CONFLICT"),
        },
      },
      {
        name: "on a pack Studio doesn't follow",
        database: "answers",
        request: newAlert("unfollowed"),
        cells: byKind(UNAUTHENTICATED, self(409, "NOT_FOLLOWED"), UNAUTHENTICATED),
      },
      {
        name: "with an archived zone",
        database: "answers",
        request: newAlert("archived"),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: newAlert("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Changing an alert (B25; T7, T8, T54): its buyer alone; anyone else NOT_FOUND, as for a missing one, whatever
    // the version they name.
    operationId: "updatePriceAlert",
    states: [
      {
        name: "the owning buyer's, another target its pack's price is under",
        database: "answers",
        params: alertAt("reached"),
        request: alertChange("reached", "target"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's whose 30 days are over, renewed",
        database: "answers",
        params: alertAt("expired"),
        request: alertChange("expired", "renew"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's on a pack no longer followed, renewed",
        database: "answers",
        params: alertAt("unfollowed"),
        request: alertChange("unfollowed", "renew"),
        cells: buyerCells(self(409, "NOT_FOLLOWED")),
      },
      {
        name: "the owning buyer's, an archived zone",
        database: "answers",
        params: alertAt("paused"),
        request: alertChange("paused", "archived"),
        cells: buyerCells(self(422, "ZONE_NOT_ACTIVE")),
      },
      {
        name: "the owning buyer's, at a version it hasn't reached",
        database: "answers",
        params: alertAt("paused"),
        request: alertChange("paused", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "the owning buyer's, no If-Match",
        database: "answers",
        params: alertAt("paused"),
        request: alertChange("paused", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the other buyer's",
        database: "answers",
        params: alertAt("others"),
        request: alertChange("others", "target"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "an unknown one",
        database: "answers",
        params: () => ({ alert_id: unknownId("pal") }),
        request: alertChange("others", "target"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Deleting an alert (B25; T7): its buyer alone; deleted already, NOT_FOUND to them too.
    operationId: "deletePriceAlert",
    states: [
      {
        name: "the owning buyer's",
        database: "answers",
        params: alertAt("deleting"),
        cells: buyerCells(self(204)),
      },
      {
        name: "the same, deleted already",
        database: "answers",
        params: alertAt("deleting"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the other buyer's",
        database: "answers",
        params: alertAt("others"),
        cells: buyerCells(NOT_FOUND_SELF, self(204)),
      },
      {
        name: "another account's, still there for every role",
        database: "answers",
        params: alertAt("nobodys"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A shop's prices in Le Prix du Jour (M08; spec §6; cat §9.2; T2, T7, T20): whoever holds
    // `confirm_prices` at the branch (the owner, a manager, a sales clerk: FQ35); its cashier and finance
    // FORBIDDEN; anyone else NOT_FOUND. One planted price counts, which everyone reads in the public
    // reads of prices, and one buyer in the question they asked; the others are expired, and nobody else
    // reads their amounts or times (world.ts plantPrices).
    operationId: "listBranchPrices",
    states: [
      {
        name: "the first branch's prices, its merchant not approved",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: proposerCells(ofBranch(200)),
      },
      {
        name: "the requests place's prices, shown to buyers while they count",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "the competitor's prices",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "the second branch's prices, none",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "a cursor that names no published pack",
        database: "answers",
        params: leadAt("place"),
        request: () => Promise.resolve({ query: { cursor: random("var") } }),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Their confirmation (M08; cat §9.2; T2, T7, T20, T54): the same people, one line at a time. At the first
    // branch, whose merchant isn't approved, STATE_CONFLICT and nothing written. An amount is found in no
    // answer but its branch's own staff's.
    operationId: "confirmBranchPrices",
    states: [
      {
        name: "a line refused at a version it hasn't reached",
        database: "answers",
        params: leadAt("place"),
        request: priceBatch("stale", (w) => w.requests.branch, []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "a confirmation at the requests place's branch",
        database: "answers",
        params: leadAt("place"),
        request: priceBatch("fresh", (w) => w.requests.branch, ["seller.eligible_branch"]),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: leadAt("place"),
        request: priceBatch("replay", (w) => w.requests.branch, ["seller.eligible_branch"]),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "a confirmation at the first branch, its merchant not approved",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: priceBatch("fresh", (w) => w.shops.branch, []),
        cells: proposerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a confirmation without a key",
        database: "answers",
        params: leadAt("place"),
        request: priceBatch("keyless", (w) => w.requests.branch, []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: priceBatch("fresh", (w) => w.requests.branch, []),
        cells: shopCells({}),
      },
    ],
  },
  {
    // The registration counts (B05, B07; ai §7.3; T7, T65, T73): any signed-in account of the app's, in its
    // own Mes zones and the zones a request adds, counts alone, naming no branch; a draft's and an archived
    // entry's ids count zero as an unknown one does. The answer gives back each id sent, so the draft asked
    // is the one Studio saves (never published), not the world's draft, whose id is planted as a sentinel
    // for Studio alone. Studio's sessions don't call the app's operations.
    operationId: "countCatalogRegistrations",
    states: [
      {
        name: "the world's variant, family, a draft, an archived family and an unknown id, in Mes zones",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: {
              entry_ids: [
                planted(world).catalog.variant,
                planted(world).entries.family,
                planted(world).entries.saved,
                planted(world).entries.archived,
                unknownId("prd"),
              ],
            },
          }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "with the world's zone added, and its archived zone",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: {
              entry_ids: [planted(world).catalog.variant],
              extra_zone_ids: [world.ids.zone, planted(world).shops.archived],
            },
          }),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "with the world's zone added",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ body: { entry_ids: [planted(world).catalog.variant], extra_zone_ids: [world.ids.zone] } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        // Last: each person's account set at its limit (60 reads in 10 minutes; docs/plans/stage-2-read-limits.md),
        // where it stays for the rest of the run: a state after this one, or a step elsewhere that calls
        // /v1/catalog/counts, would answer 429 unless it clears `app.read_limit` first.
        name: "past the account's limit of counted reads",
        database: "answers",
        request: async ({ world, role }) => {
          if (isPerson(role)) await planted(world).readLimit(role, 60);
          return { body: { entry_ids: [planted(world).catalog.variant], extra_zone_ids: [world.ids.zone] } };
        },
        cells: byKind(UNAUTHENTICATED, self(429, "RATE_LIMITED"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A branch's stock (M11; spec §9, §18; T20): the branch's own staff, its lines with their
    // versions. Before any movement a role records (recordStockMovement, below), so a line's history
    // names its keeper alone (world.ts plantStock).
    operationId: "listBranchStock",
    states: [
      {
        name: "the first branch's stock",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "one variant's line",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: ({ world }) => Promise.resolve({ query: { variant_id: planted(world).catalog.variant } }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "a page of one",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: queried({ limit: "1" }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "a cursor that isn't one of the branch's lines",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: () => Promise.resolve({ query: { cursor: random("var") } }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the second branch's stock",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: stockReaders(SECOND_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "a branch in a zone Studio archived, with no stock",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.archivedBranch }),
        cells: stockReaders(["staff.owner"], ofBranch(200)),
      },
      {
        name: "the competitor's stock",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: stockReaders(["seller.competing_branch"], ofBranch(200)),
      },
      {
        // A suspended branch keeps its staff's rights; only its features are off (A14).
        name: "the suspended branch's stock",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: stockReaders(SUSPENDED_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A branch's history (M11): each movement with its note and who recorded it, by grant and name,
    // for the branch's own staff; a merge's by Studio, never its operator or reason; the cursor a
    // movement of that branch's.
    operationId: "listStockMovements",
    states: [
      {
        name: "the first branch's history",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the history of the branch whose plan gave a buyer their unit: the plan, never the buyer",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).campaigns.collected.branch }),
        cells: stockReaders(["staff.owner", "staff.finance"], ofBranch(200)),
      },
      {
        name: "one variant's history",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: ({ world }) => Promise.resolve({ query: { variant_id: planted(world).catalog.variant } }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "a page of one",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: queried({ limit: "1" }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "a cursor at the second branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).stock.receipts.second } }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a cursor that isn't one of the branch's movements",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: () => Promise.resolve({ query: { cursor: random("smv") } }),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the first branch's history just after a merge",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: historyAfterMerge(),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the second branch's history",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: stockReaders(SECOND_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the competitor's history",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: stockReaders(["seller.competing_branch"], ofBranch(200)),
      },
      {
        name: "the suspended branch's history",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: stockReaders(SUSPENDED_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A movement (M11; spec §9, §18; T20, T22, T23, T54): its receipt, the variant and the line
    // locked, the policy (adjust_stock: the owner and a manager), then the ledger. A variant that
    // isn't in the catalog answers NOT_FOUND naming variant_id, which a guessed branch's answer
    // doesn't: the database suite proves it (tests/src/stock/movements.test.ts).
    operationId: "recordStockMovement",
    states: [
      {
        name: "a receipt at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("receipt"),
        cells: managerCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("replay"),
        cells: managerCells(ofBranch(201)),
      },
      {
        name: "the same key with another quantity",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("mismatch"),
        cells: managerCells(ofBranch(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a count at the line's version now",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("count"),
        cells: managerCells(ofBranch(201)),
      },
      {
        name: "a count at a version the line hasn't reached",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("ahead"),
        cells: managerCells(ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "a shelf sale of more than the free stock",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("oversold"),
        cells: managerCells(ofBranch(409, "STOCK_CONFLICT")),
      },
      {
        name: "a discrepancy",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("discrepancy"),
        cells: managerCells(ofBranch(201)),
      },
      {
        // Spec §9's physical exceptions: the line promises the owning buyer's held unit (the lapsed one
        // released by the first movement here), so a count of none leaves it uncovered, and the answer carries
        // `uncovered_delta` and `counts_after.uncovered`; units received then cover it first, the line as
        // before for the rows after.
        name: "a count finding fewer units than the line promises",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("short"),
        cells: managerCells(ofBranch(201)),
      },
      {
        name: "units received, covering the uncovered unit first",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("receipt"),
        cells: managerCells(ofBranch(201)),
      },
      {
        name: "a receipt of a merged variant",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("merged"),
        cells: managerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: movementRequest("keyless"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "at the second branch, where only the owner may record one",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        request: movementRequest("receipt", STOCK_AT_SECOND),
        cells: shopCells({ "staff.owner": ofBranch(201), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "at the competitor's branch, whose sales clerk may not",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: movementRequest("receipt", STOCK_AT_COMPETITOR),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        // A suspended branch keeps its staff's rights; only its features are off (A14).
        name: "at the suspended branch, by its manager or the owner",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        request: movementRequest("receipt", STOCK_AT_SUSPENDED),
        cells: shopCells({ "staff.owner": ofBranch(201), "staff.suspended_branch": ofBranch(201) }),
      },
      {
        name: "at an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: movementRequest("receipt"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A product saved whole (M07; ADR-090; T7, T20, T54): whoever holds a catalog task at the branch, with the task of
    // each part sent, a price's (`confirm_prices`) and a count's (`adjust_stock`), a sales clerk holding the first
    // alone. At the first branch, whose merchant isn't approved, no price: STATE_CONFLICT and nothing written. An
    // amount is found in no answer but those of its branch's staff who may give one. After the prices' and the
    // stock's reads and commands, whose cells start from what's planted: a count here is in the line's history.
    operationId: "saveBranchProduct",
    states: [
      {
        name: "a price refused at a version it hasn't reached",
        database: "answers",
        params: leadAt("place"),
        request: productSave("stale", (w) => w.requests.branch, []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(409, "VERSION_CONFLICT") }),
      },
      {
        name: "a product and its price at the requests place's branch",
        database: "answers",
        params: leadAt("place"),
        request: productSave("priced", (w) => w.requests.branch, ["seller.eligible_branch"]),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "a pack nobody followed, listed there with its first price",
        database: "answers",
        params: leadAt("place"),
        request: productSave("opening", (w) => w.requests.branch, ["seller.eligible_branch"]),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: leadAt("place"),
        request: productSave("replay", (w) => w.requests.branch, ["seller.eligible_branch"]),
        cells: shopCells({ "seller.eligible_branch": ofBranch(201) }),
      },
      {
        name: "a price at the first branch, its merchant not approved",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: productSave("priced", (w) => w.shops.branch, []),
        cells: proposerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a new product and its count there",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: productSave("counted", (w) => w.shops.branch, []),
        cells: managerCells(ofBranch(201)),
      },
      {
        name: "a new product and its count at the competitor's branch, by its sales clerk",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: productSave("counted", (w) => w.shops.competitorBranch, []),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        // Its note, its recording's id and its photo's are the branch's staff's alone (ADR-092, ADR-104): no price that
        // counts shows them. A colleague's recording or photo answers NOT_FOUND naming its place, as an unknown one
        // does, which the database suite compares (tests/src/catalog/shop-details.test.ts, product-photos.test.ts): a
        // body's id isn't the path's.
        name: "a new product there with what its shop says of it, written, recorded and photographed",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: productSave("said", (w) => w.shops.branch, []),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "a save without a key",
        database: "answers",
        params: leadAt("place"),
        request: productSave("keyless", (w) => w.requests.branch, []),
        cells: shopCells({ "seller.eligible_branch": ofBranch(422, "INVALID_REQUEST") }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: productSave("priced", (w) => w.requests.branch, []),
        cells: shopCells({}),
      },
    ],
  },
  {
    // S02 (spec §19; ux §27): what a merge would touch, by counts, for Studio's admin alone.
    operationId: "previewVariantMerge",
    states: [
      {
        name: "a duplicate with units at the first branch",
        database: "answers",
        request: mergePreviewRequest("fresh"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a duplicate followed in Le Prix du Jour",
        database: "answers",
        request: mergePreviewRequest("followed"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a variant into itself",
        database: "answers",
        request: mergePreviewRequest("same"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown duplicate",
        database: "answers",
        request: mergePreviewRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "a duplicate merged before",
        database: "answers",
        request: mergePreviewRequest("merged"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S02's merge (spec §19, §26; T22, T24, T54): its receipt, both variants and the lines locked,
    // the preview, then a merge_out and a merge_in at each branch. Last, after every read of a
    // branch's stock. A duplicate with units reserved or pooled (UNITS_COMMITTED) needs a Stage 2
    // reservation; the database suite plants one by hand (tests/src/stock/merges.test.ts).
    operationId: "mergeVariants",
    states: [
      { name: "a fresh preview", database: "answers", request: mergeRequest("fresh"), cells: ADMIN_ONLY(studio(201)) },
      {
        name: "the same key and body again",
        database: "answers",
        request: mergeRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        request: mergeRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a duplicate merged into another variant since",
        database: "answers",
        request: mergeRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "PREVIEW_STALE")),
      },
      {
        name: "another operator's preview",
        database: "answers",
        request: mergeRequest("foreign"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: mergeRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A merchant's staff (M21; spec §18, §26): its owner's alone, every grant and invitation, a name
    // only once accepted, never a whole number (T13, T21).
    operationId: "listStaffGrants",
    states: [
      {
        name: "the world's merchant",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        cells: ownerCells(ofOwner(200)),
      },
      {
        name: "the competitor",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown merchant",
        database: "answers",
        params: () => ({ merchant_id: unknownId("mer") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // An owner's invitation (T54, T60): the policy, then the key, then the branch and the number. A
    // branch of the competitor answers NOT_FOUND naming `branch_id`, as an unknown one does, which the
    // database suite compares (tests/src/pro/staff.test.ts): a body's id isn't the path's, so this
    // harness's guessed ids don't reach it.
    operationId: "inviteStaff",
    states: [
      {
        name: "a fresh number at the first branch",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: invitationRequest("fresh"),
        cells: ownerCells(ofOwner(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: invitationRequest("replay"),
        cells: ownerCells(ofOwner(201)),
      },
      {
        name: "the same key with another role",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: invitationRequest("mismatch"),
        cells: ownerCells(ofOwner(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a number dev doesn't hold",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: invitationRequest("unlisted"),
        cells: ownerCells(ofOwner(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: invitationRequest("keyless"),
        cells: ownerCells(ofOwner(422, "INVALID_REQUEST")),
      },
      {
        // A suspended branch keeps its staff; the owner still invites there (A14).
        name: "a fresh number at the suspended branch",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        request: invitationRequest("fresh", (w) => w.shops.suspendedBranch),
        cells: ownerCells(ofOwner(201)),
      },
      {
        name: "the competitor",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.competitor }),
        request: invitationRequest("fresh"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // An invitation's acceptance (M21's Invitation reçue): the invited number's account alone; to
    // anyone else it's missing (T7, T21). cashier.other_branch accepts the one waiting for it, and so
    // is finance at the second branch too until revokeStaffGrant, the next row, revokes it.
    operationId: "acceptStaffGrant",
    states: [
      {
        name: "an unknown id",
        database: "answers",
        params: () => ({ grant_id: unknownId("grt") }),
        cells: shopCells({}),
      },
      {
        name: "an invitation to a number no account holds",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.invitations.unaccounted }),
        cells: shopCells({}),
      },
      {
        name: "an invitation to cashier.other_branch's number, revoked",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.invitations.revoked }),
        cells: shopCells({ "cashier.other_branch": self(409, "STATE_CONFLICT") }),
      },
      {
        name: "the invitation waiting for cashier.other_branch",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.invitations.waiting }),
        cells: shopCells({ "cashier.other_branch": self(200) }),
      },
      {
        name: "the same invitation, accepted",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.invitations.waiting }),
        cells: shopCells({ "cashier.other_branch": self(200) }),
      },
    ],
  },
  {
    // A revocation (spec §26): the merchant's owner alone; to anyone else a grant is missing (T7).
    // Last: it ends the grant cashier.other_branch accepted in the row before.
    operationId: "revokeStaffGrant",
    states: [
      {
        name: "an unknown id",
        database: "answers",
        params: () => ({ grant_id: unknownId("grt") }),
        cells: shopCells({}),
      },
      {
        name: "the owner's own grant",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.ownerGrant }),
        cells: shopCells({ "staff.owner": ofOwner(409, "STATE_CONFLICT") }),
      },
      {
        name: "the competitor's sales clerk's grant",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.competitorGrant }),
        cells: shopCells({}),
      },
      {
        name: "the manager the owner let go",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.revokedGrant }),
        cells: shopCells({ "staff.owner": ofOwner(200) }),
      },
      {
        name: "an invitation to a number no account holds",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.invitations.unaccounted }),
        cells: shopCells({ "staff.owner": ofOwner(200) }),
      },
      {
        name: "the grant cashier.other_branch accepted",
        database: "answers",
        params: (world) => ({ grant_id: planted(world).team.invitations.waiting }),
        cells: shopCells({ "staff.owner": ofOwner(200) }),
      },
    ],
  },
  {
    // S14's switches (spec §19): every switch with its scope's name, the suspended branch's five
    // among them, to Studio's admin alone.
    operationId: "listFeatureSwitches",
    states: [{ name: "the switches", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    // A preview (ux §27): counts and the scope's name, nothing written but the preview.
    operationId: "previewFeatureSwitch",
    states: [
      {
        name: "closing requests at a fresh zone",
        database: "answers",
        request: switchPreviewRequest("fresh"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "opening requests at the suspended branch",
        database: "answers",
        request: switchPreviewRequest("suspended"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a zone that isn't there",
        database: "answers",
        request: switchPreviewRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "opening a zone none closed",
        database: "answers",
        request: switchPreviewRequest("unchanged"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "turning an AI workflow off at the platform, counting nobody",
        database: "answers",
        request: switchPreviewRequest("platform"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the platform under another id",
        database: "answers",
        request: switchPreviewRequest("otherPlatform"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "an AI workflow at a zone",
        database: "answers",
        request: switchPreviewRequest("aiAtZone"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The admin's command (T54): its receipt, the preview's owner and freshness, then the switch.
    operationId: "applyFeatureSwitch",
    states: [
      {
        name: "the admin's own fresh preview",
        database: "answers",
        request: switchApplyRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: switchApplyRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        request: switchApplyRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a preview its switch moved past",
        database: "answers",
        request: switchApplyRequest("moved"),
        cells: ADMIN_ONLY(studio(409, "PREVIEW_STALE")),
      },
      {
        name: "another operator's preview",
        database: "answers",
        request: switchApplyRequest("foreign"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: switchApplyRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The history, with each change's reason, its scope's name as it was and its operator.
    operationId: "listFeatureSwitchChanges",
    states: [
      { name: "the history", database: "answers", cells: ADMIN_ONLY(studio(200)) },
      {
        name: "a cursor that isn't one of the history's",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("fsc") } }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The shops (studio §7.1), Boutiques: each with its branches, their
    // localities and where its verification stands, nothing of an owner or staff.
    operationId: "listStudioShops",
    states: [
      { name: "the merchants", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the world's merchant by its name",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { q: planted(world).shops.merchantName } }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "those waiting for Studio, a page of one",
        database: "answers",
        request: () => Promise.resolve({ query: { status: "submitted", limit: "1" } }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one of the merchants'",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: `n.QWxwaGE.${random("mer")}` } }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a cursor that names no submission waiting for Studio",
        database: "answers",
        request: () => Promise.resolve({ query: { status: "submitted", cursor: `0.${random("vev")}` } }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A shop's page (studio §7.3): its details, its branches with their public page, their products
    // counted and their team, a role and a number's last two digits (T13); never a name, an offer, a
    // price or a stock quantity.
    operationId: "getStudioShop",
    states: [
      {
        name: "the world's merchant",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).shops.merchant }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        // Approved, so its branches say their public page's id and standing.
        name: "a published merchant",
        database: "answers",
        params: (world) => ({ merchant_id: planted(world).requests.offerShops.place.merchant }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown merchant",
        database: "answers",
        params: () => ({ merchant_id: unknownId("mer") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A branch's registered products, as its own staff list them (cat §5.1).
    operationId: "listStudioBranchProducts",
    states: [
      {
        name: "the world's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "a cursor at the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).registrations.competitor } }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Studio's operators (S14), masked (T13): their names and their numbers' last two digits.
    operationId: "listStudioStaff",
    states: [{ name: "the operators", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    // S14's models and prompt versions in use (ai §12.1, §17; FQ59), to the admin alone: never an account
    // id, a token or an endpoint (T57).
    operationId: "getStudioAiModels",
    states: [{ name: "the models in use", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    // S14's month of AI spending (ai §15.3; FQ63, FQ95, FQ98), to the admin and finance: the world's month
    // past 80 %, each crossing with its time. Support is refused here, and its overview is scanned without
    // S01's line (`studio.support`).
    operationId: "getStudioAiBudget",
    states: [
      {
        name: "the month past 80 %",
        database: "answers",
        cells: studioCells({ admin: studio(200), finance: studio(200), support: FORBIDDEN_STUDIO }),
      },
    ],
  },
  {
    // S13's AI overview (ai §17; cat §13.3; FQ95): the period's usage by mode, role and model, the world's
    // calls among it, to the admin and finance alone: aggregates, never a session, an account, a prompt, a
    // text or a budget (T68).
    operationId: "getStudioAiUsage",
    states: [
      {
        name: "this month's usage",
        database: "answers",
        request: () => Promise.resolve({ query: { period: "this_month" } }),
        cells: studioCells({ admin: studio(200), finance: studio(200), support: FORBIDDEN_STUDIO }),
      },
      {
        name: "last month",
        database: "answers",
        request: () => Promise.resolve({ query: { period: "last_month" } }),
        cells: studioCells({ admin: studio(200), finance: studio(200), support: FORBIDDEN_STUDIO }),
      },
    ],
  },
  {
    // S02 / Vocabulaire (ai §17; docs/plans/stage-2a-studio-ai.md section 3): the terms by phrase, to the admin
    // alone: each phrase, its category or value and its operator, never its history's reasons.
    operationId: "listStudioVocabulary",
    states: [
      { name: "every term", database: "answers", cells: ADMIN_ONLY(studio(200)) },
      {
        name: "the clarify terms",
        database: "answers",
        request: () => Promise.resolve({ query: { kind: "clarify" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the retired terms",
        database: "answers",
        request: () => Promise.resolve({ query: { status: "retired" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the terms starting with a planted phrase's word",
        database: "answers",
        request: () => Promise.resolve({ query: { q: "Sentinelle" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a cursor that isn't one of the terms'",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("voc") } }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A term with its history (ai §16.2): who changed it, when and why, to the admin alone.
    operationId: "getStudioVocabularyTerm",
    states: [
      {
        name: "a category term",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.category }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a value term",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.value }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a clarify term",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.clarify }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a retired term, with its two versions",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.retired }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a term that isn't there",
        database: "answers",
        params: () => ({ term_id: random("voc") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The admin's command (T54): its receipt, the term; no catalog version (ADR-041).
    operationId: "createStudioVocabularyTerm",
    states: [
      {
        name: "a category term",
        database: "answers",
        request: vocabularyCreateRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: vocabularyCreateRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another phrase",
        database: "answers",
        request: vocabularyCreateRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: vocabularyCreateRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a category that isn't there",
        database: "answers",
        request: vocabularyCreateRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The admin's change (T54): the vocabulary's lock, the term's version, its kind kept.
    operationId: "updateStudioVocabularyTerm",
    states: [
      {
        name: "under the version read",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.updating }),
        request: vocabularyUpdateRequest(1),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.category }),
        request: vocabularyUpdateRequest(7),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a retired term",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.retired }),
        request: vocabularyUpdateRequest(2),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.category }),
        request: vocabularyUpdateRequest(null),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a term that isn't there",
        database: "answers",
        params: () => ({ term_id: random("voc") }),
        request: vocabularyUpdateRequest(1),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The admin's retirement (T54): kept with its history, read by nothing from then on.
    operationId: "retireStudioVocabularyTerm",
    states: [
      {
        name: "a term at its version",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.retiring.retire }),
        request: vocabularyRetireRequest("retire", "fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.retiring.replay }),
        request: vocabularyRetireRequest("replay", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.retiring.mismatch }),
        request: vocabularyRetireRequest("mismatch", "mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a term retired already",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.retired }),
        request: vocabularyRetireRequest("retired", "fresh", 2),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.category }),
        request: vocabularyRetireRequest("category", "fresh", 7),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ term_id: planted(world).vocabulary.category }),
        request: vocabularyRetireRequest("category", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a term that isn't there",
        database: "answers",
        params: () => ({ term_id: random("voc") }),
        request: vocabularyRetireRequest("category", "fresh"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S13 / Recherches sans résultat (ai §17; cat §3.1; FQ94): this month's terms, from three accounts each,
    // to the admin and support: never an account, how many searched, the text, a zone or a time of day (T68).
    operationId: "listStudioUnmetSearches",
    states: [
      { name: "this month's terms", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the world's category's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { category_id: world.ids.category } }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one of the list's",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: "f".repeat(64) } }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S13 / Catalogue et demande (cat §13.3): the catalog's measures, to the admin alone: counts, never a
    // request, a shop, a search's words or a person.
    operationId: "getStudioCatalogMeasures",
    states: [
      {
        name: "this month's",
        database: "answers",
        request: () => Promise.resolve({ query: { period: "this_month" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "last month's",
        database: "answers",
        request: () => Promise.resolve({ query: { period: "last_month" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
    ],
  },
  {
    // S02 / Indexation (ai §11.2, §17; F25): every model's jobs, newest first, with the index's health, to the
    // admin alone: an entry's title and kind, never its text, a vector, a provider's words or a reason.
    operationId: "listStudioIndexingJobs",
    states: [
      { name: "the jobs", database: "answers", cells: ADMIN_ONLY(studio(200)) },
      {
        name: "the failed jobs",
        database: "answers",
        request: () => Promise.resolve({ query: { state: "failed" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a cursor that isn't one of the jobs'",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("idx") } }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    operationId: "getStudioIndexingJob",
    states: [
      {
        name: "the world's variant's job, pending",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.pending }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a job failed after its three tries",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.refused }),
        cells: ADMIN_ONLY(studio(200)),
      },
    ],
  },
  {
    // The admin's retry (T54; F25): its receipt, the job pending again; the reason kept in the history alone.
    operationId: "retryStudioIndexingJob",
    states: [
      {
        name: "a failed job at its version",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.retry }),
        request: retryRequest("retry", "fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.replay }),
        request: retryRequest("replay", "replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.mismatch }),
        request: retryRequest("mismatch", "mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a job that isn't failed",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.pending }),
        request: retryRequest("pending", "fresh"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a retry at another version",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.refused }),
        request: retryRequest("refused", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a retry without If-Match",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.refused }),
        request: retryRequest("refused", "unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ job_id: planted(world).indexing.failed.refused }),
        request: retryRequest("refused", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The reindex's progress (ai §17; F26): none in the world, the serving model's counts, to the admin alone.
    operationId: "getStudioReindex",
    states: [{ name: "the serving model's progress", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    // S02's categories (cat §3.1): each with its published schema, its draft and their operators, to
    // Studio's admin alone.
    operationId: "listStudioCategories",
    states: [{ name: "the categories", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    operationId: "getStudioCategory",
    states: [
      {
        name: "the world's category, its schema published and a draft",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        cells: ADMIN_ONLY(studio(200)),
      },
    ],
  },
  {
    // The admin's command (T54): its receipt, the parent and its depth, then a sibling's name.
    operationId: "createStudioCategory",
    states: [
      {
        name: "a category under the world's",
        database: "answers",
        request: categoryCreateRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: categoryCreateRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another name",
        database: "answers",
        request: categoryCreateRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: categoryCreateRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a parent that isn't there",
        database: "answers",
        request: categoryCreateRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "a parent already three deep",
        database: "answers",
        request: categoryCreateRequest("deep"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a sibling's name in capitals",
        database: "answers",
        request: categoryCreateRequest("taken"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A draft's save (T54): under the category's version; a published key keeps its meaning.
    operationId: "saveCategorySchemaDraft",
    states: [
      {
        name: "a category's draft under the version read",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.saved }),
        request: schemaSaveRequest("current"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        request: schemaSaveRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        request: schemaSaveRequest("unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a published key in another unit",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        request: schemaSaveRequest("retyped"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A publication (T54, T55): its receipt, the version, the draft as read; then never changed.
    operationId: "publishCategorySchema",
    states: [
      {
        name: "a category's draft as read",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.publishing.fresh }),
        request: schemaPublishRequest("fresh", (w) => w.categories.publishing.fresh, 2),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.publishing.replay }),
        request: schemaPublishRequest("replay", (w) => w.categories.publishing.replay, 1),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.publishing.mismatch }),
        request: schemaPublishRequest("mismatch", (w) => w.categories.publishing.mismatch, 1),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        request: schemaPublishRequest("stale", () => "", 2),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a category with no draft",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.closed }),
        request: schemaPublishRequest("undrafted", () => "", 2),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        request: schemaPublishRequest("keyless", () => "", 2),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a number that isn't the draft's",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        request: schemaPublishRequest("unnumbered", () => "", 2),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Public (cat §3.1): the latest published schema, never the draft, whose label is planted for
    // Studio's admin alone; a category not offered, or with nothing published, as none.
    operationId: "getCategorySchema",
    states: [
      {
        name: "the world's category, its schema published and a draft",
        database: "answers",
        params: (world) => ({ category_id: world.ids.category }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a closed category, its schema published",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.closed }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "an open category under a closed one, its schema published",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.underClosed }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "a category with only a draft",
        database: "answers",
        params: (world) => ({ category_id: planted(world).categories.unpublished }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S02's catalog (cat §2, §11): every entry with its published version, its draft, its aliases and
    // operators, to Studio's admin alone.
    operationId: "listStudioCatalog",
    states: [
      {
        name: "the world's category's entries",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { category_id: world.ids.category } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the packs followed in Le Prix du Jour",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { category_id: world.ids.category, followed: "true" } }),
        cells: ADMIN_ONLY(studio(200)),
      },
    ],
  },
  {
    operationId: "getStudioCatalogEntry",
    states: [
      {
        name: "a variant followed in Le Prix du Jour",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.shown }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a published family with a draft of its next version",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a family never published",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.draft }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        params: () => ({ entry_id: random("prd") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The admin's command (T54): its receipt, the category and its published schema, the attributes.
    operationId: "createCatalogFamily",
    states: [
      {
        name: "a family in the world's category",
        database: "answers",
        request: familyCreateRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: familyCreateRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another title",
        database: "answers",
        request: familyCreateRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: familyCreateRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a category that isn't there",
        database: "answers",
        request: familyCreateRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "a category whose schema is only a draft",
        database: "answers",
        request: familyCreateRequest("unpublished"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The admin's command (T54): its receipt, the family shared, exact or generic (FQ53).
    operationId: "createCatalogVariant",
    states: [
      {
        name: "an exact variant in the world's published family",
        database: "answers",
        request: variantCreateRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: variantCreateRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a family that isn't there",
        database: "answers",
        request: variantCreateRequest("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "a family discarded before any publication",
        database: "answers",
        request: variantCreateRequest("archived"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a model without a brand",
        database: "answers",
        request: variantCreateRequest("unbranded"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A save (T54): under the entry's version; once published, the material rule (CAT-07).
    operationId: "saveCatalogVersion",
    states: [
      {
        name: "a draft under the version read",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.saved }),
        request: entrySaveRequest("current"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        request: entrySaveRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        request: entrySaveRequest("unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a published variant given a brand",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.material }),
        request: entrySaveRequest("material"),
        cells: ADMIN_ONLY(studio(422, "MATERIAL_CHANGE")),
      },
      {
        name: "an entry discarded before any publication",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.archived }),
        request: entrySaveRequest("archived"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        params: () => ({ entry_id: random("var") }),
        request: entrySaveRequest("current"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A discard (T54): its receipt, the entry's version, the draft as read; nothing deleted.
    operationId: "discardCatalogDraft",
    states: [
      {
        name: "a draft never published",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.discarding.fresh }),
        request: discardRequest("fresh", () => ""),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.discarding.replay }),
        request: discardRequest("replay", (w) => w.entries.discarding.replay),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        request: discardRequest("keyless", () => ""),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        request: discardRequest("stale", () => ""),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a published variant with no draft",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.variant }),
        request: discardRequest("undrafted", () => ""),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        params: () => ({ entry_id: random("prd") }),
        request: discardRequest("unknown", () => ""),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Public (cat §2.3): the latest published version, never a draft, an alias or an operator, whose
    // titles and aliases are planted for Studio's admin alone; an entry never published as none.
    operationId: "getCatalogEntry",
    states: [
      {
        name: "a published family with its variants, a draft of its next version waiting",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a published variant with an alias",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.variant }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a Stage 1 variant merged into another, archived",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).catalog.merged }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a published family showing an approved image, by its squares alone",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).images.showing }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a published family whose image was revoked since (T64), no image named",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).images.showedRevoked }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a published family whose image was revoked for a replacement, the replacement's squares alone",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).images.showingReplaced }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a published family naming three images, two of them revoked since, the third's squares alone",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).images.showingSeveral }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a family never published",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.draft }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "a family discarded before any publication",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.archived }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A publication's checks (S02; cat §3.2): the draft's public card as it will read, its title
    // planted for Studio's admin alone, who alone reads a draft; the probable duplicates.
    operationId: "previewCatalogPublish",
    states: [
      {
        name: "a family never published, its title planted",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.draft }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a published family with a draft of its next version, and its variants",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a published variant with no draft",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.variant }),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        params: () => ({ entry_id: random("prd") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A publication (T54): its receipt, the locks, the entry's version, the draft as read, the checks.
    operationId: "publishCatalogEntry",
    states: [
      {
        name: "a family's draft that passes every check",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.publishing.fresh }),
        request: publishRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.publishing.replay }),
        request: publishRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a draft without an image (the check `image`)",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.draft }),
        request: publishRequest("fresh"),
        cells: ADMIN_ONLY(studio(409, "CATALOG_CHECKS_FAILED")),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        request: publishRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a published variant with no draft",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.variant }),
        request: publishRequest("fresh"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).entries.family }),
        request: publishRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        params: () => ({ entry_id: random("prd") }),
        request: publishRequest("fresh"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // An archive's preview (S02; cat §2.3): counts only (T8), for the operator who made it.
    operationId: "previewCatalogArchive",
    states: [
      {
        name: "a published family with its variants",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: { entry_id: planted(world).entries.family } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a variant followed in Le Prix du Jour",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: { entry_id: planted(world).dailyPacks.shown } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a family never published",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: { entry_id: planted(world).entries.draft } }),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        request: () => Promise.resolve({ body: { entry_id: random("prd") } }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // An archive (T54): its receipt, the entry's Stage 1 row then the entry locked, the preview
    // checked again; the reason, Studio's admin's alone.
    operationId: "archiveCatalogEntry",
    states: [
      {
        name: "a fresh preview",
        database: "answers",
        request: archiveRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: archiveRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        request: archiveRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a draft of the entry saved since",
        database: "answers",
        request: archiveRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "PREVIEW_STALE")),
      },
      {
        name: "another operator's preview",
        database: "answers",
        request: archiveRequest("foreign"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: archiveRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Following a pack in Le Prix du Jour (S02; cat §9.3; ADR-071): the admin's alone, with their reason; what
    // the variant is comes from its entry, never from the body.
    operationId: "followDailyPack",
    states: [
      {
        name: "a variant exact enough to compare",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.following.fresh }),
        request: followRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.following.replay }),
        request: followRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.following.mismatch }),
        request: followRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "a variant missing what its category requires",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.lacking }),
        request: followRequest("fresh"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "another version",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.following.refused }),
        request: followRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ entry_id: planted(world).dailyPacks.following.refused }),
        request: followRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        params: () => ({ entry_id: random("var") }),
        request: followRequest("fresh"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A stop's preview (S02; ux §27): counts only (T8), for the operator who made it.
    operationId: "previewDailyPackStop",
    states: [
      {
        name: "a pack followed",
        database: "answers",
        request: async ({ world }) => {
          const { variant, sentinel } = await planted(world).dailyPacks.followed();
          return { body: { variant_id: variant }, sentinels: [sentinel] };
        },
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        // Its prices, the questions about it and the alerts on it are counted, and nothing else said of them (T8).
        name: "the pack a price counts on, which buyers wait for",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: { variant_id: planted(world).dailyPacks.counted } }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a variant that isn't followed",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: { variant_id: planted(world).dailyPacks.lacking } }),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a variant that isn't there",
        database: "answers",
        request: () => Promise.resolve({ body: { variant_id: random("var") } }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A stop (T54, T72): its receipt, the variant, the pack's row then the entry locked, the preview checked
    // again; the reason, Studio's admin's alone.
    operationId: "stopDailyPack",
    states: [
      {
        name: "a fresh preview",
        database: "answers",
        request: stopRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: stopRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another reason",
        database: "answers",
        request: stopRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "the pack stopped since",
        database: "answers",
        request: stopRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "PREVIEW_STALE")),
      },
      {
        name: "another operator's preview",
        database: "answers",
        request: stopRequest("foreign"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: stopRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Public (cat §3.3, §5.2; ADR-041): published cards and a total; never a draft's title, a shop type's
    // never-published family, an alias or an operator; the query's text never logged (T68).
    operationId: "searchCatalog",
    states: [
      {
        name: "the world's category",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { category_id: world.ids.category } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "words of the world's catalog",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { q: planted(world).catalog.word } }),
        cells: everyRole(everyone(200)),
      },
      {
        // The alias, planted for Studio's admin alone, finds its variant: the card carries no alias,
        // and no log line the query (T68).
        name: "the published variant's alias",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { q: planted(world).entries.alias } }),
        cells: everyRole(everyone(200)),
      },
      {
        // Nothing published answers: a signed-in account's search is counted, its words written for Studio
        // from the third account (FQ94), which the roles make.
        name: "a product nobody sells",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { q: planted(world).unmet.product } }),
        cells: everyRole(everyone(200)),
      },
      {
        // Words that hold a phone may name a person: never written, however many accounts searched them
        // (the harness's "kept"; T68).
        name: "a person's name and phone",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { q: `${planted(world).unmet.name} ${planted(world).unmet.phone}` } }),
        cells: everyRole(everyone(200)),
      },
      {
        // Nor those with a phone said aloud, which no contact rule finds.
        name: "a person's name and a phone in words",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { q: `${planted(world).unmet.name} soixante dix douze trente` } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "what the world's shop type shows",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { shop_type_id: planted(world).shopTypes.shown } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a page of one",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { category_id: world.ids.category, limit: "1" } }),
        cells: everyRole(everyone(200)),
      },
      {
        // Cards showing a library image, its replacement, or none after a revocation (ADR-046).
        name: "families showing the photo library's images",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { q: planted(world).images.word } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a cursor that isn't one of the search's",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("var") } }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Public (M07 / Recherche's "Marque"): brands and counts, about no one.
    operationId: "listCatalogBrands",
    states: [
      {
        name: "the world's category",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { category_id: world.ids.category } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a cursor that isn't a brand's",
        database: "answers",
        request: queried({ cursor: "Pas une marque" }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Public (cat §2.1; T65): navigation, its offered categories and published families by id; a
    // never-published family on a type, planted, never listed.
    operationId: "listShopTypes",
    states: [{ name: "every shop type", database: "answers", cells: everyRole(everyone(200)) }],
  },
  {
    // S02 / Types de boutique: the families by Studio's current title, a draft's included, to the admin alone.
    operationId: "listStudioShopTypes",
    states: [{ name: "every shop type", database: "answers", cells: ADMIN_ONLY(studio(200)) }],
  },
  {
    // The admin's command (T54): its receipt, the name's folded form, the ids; the reason, no one's to read.
    operationId: "createShopType",
    states: [
      {
        name: "a type showing the world's category and its never-published family",
        database: "answers",
        request: shopTypeCreateRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: shopTypeCreateRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another name",
        database: "answers",
        request: shopTypeCreateRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: shopTypeCreateRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The admin's change (T54): the type's lock, its version; the reason, no one's to read.
    operationId: "updateShopType",
    states: [
      {
        name: "under the version read",
        database: "answers",
        params: (world) => ({ shop_type_id: planted(world).shopTypes.updating }),
        request: shopTypeUpdateRequest("current"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ shop_type_id: planted(world).shopTypes.shown }),
        request: shopTypeUpdateRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: (world) => ({ shop_type_id: planted(world).shopTypes.shown }),
        request: shopTypeUpdateRequest("unmatched"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a type that isn't there",
        database: "answers",
        params: () => ({ shop_type_id: random("sht") }),
        request: shopTypeUpdateRequest("current"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // What a merchant would browse (S02; cat §3.1): counts only, the type as Studio reads it.
    operationId: "previewShopType",
    states: [
      {
        name: "the world's shop type",
        database: "answers",
        params: (world) => ({ shop_type_id: planted(world).shopTypes.shown }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a type that isn't there",
        database: "answers",
        params: () => ({ shop_type_id: random("sht") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The admin's upload (S02 / Photothèque; ADR-046; T15, T54): the receipt keeps the ids, never the
    // signed URL, which only the admin reads, at its place.
    operationId: "createStudioCatalogUpload",
    states: [
      {
        name: "a photograph",
        database: "answers",
        request: imageUploadRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again, before the file arrived",
        database: "answers",
        request: imageUploadRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key with another size",
        database: "answers",
        request: imageUploadRequest("mismatch"),
        cells: ADMIN_ONLY(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: imageUploadRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The library, newest first (S02 / Photothèque): sources, reasons and a revoked image's id, the
    // admin's alone; an approved image's squares at their place.
    operationId: "listStudioCatalogImages",
    states: [
      { name: "every image", database: "answers", request: queried({ limit: "100" }), cells: ADMIN_ONLY(studio(200)) },
      {
        name: "the revoked images",
        database: "answers",
        request: queried({ state: "revoked", limit: "100" }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "a cursor naming no image",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: random("img") } }),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One image's record and the entries that show it (S02 / Approbation d'une photo): never a URL
    // to the original, whatever its state.
    operationId: "getStudioCatalogImage",
    states: [
      ...(["uploading", "review", "approved", "rejected", "revoked"] as const).map((which) => ({
        name: `an image ${which === "review" ? "waiting for review" : which}`,
        database: "answers" as const,
        params: (world: World) => ({ image_id: planted(world).images[which] }),
        cells: ADMIN_ONLY(studio(200)),
      })),
      {
        name: "an image that isn't there",
        database: "answers",
        params: () => ({ image_id: random("img") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The original, through a URL signed for minutes after the check (T14): to the admin alone.
    operationId: "createCatalogImageReadUrl",
    states: [
      {
        // `upload_id` isn't the path's: the scanner holds the URL to that upload's checked original.
        name: "a checked image",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.review, upload_id: planted(world).images.reviewUpload }),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "an image the check refused",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.refused }),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an image whose file hasn't arrived",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.uploading }),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an image that isn't there",
        database: "answers",
        params: () => ({ image_id: random("img") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Studio's decision (cat §4.1, §4.2; T54, T71): the record, the derive job, the audit and outbox.
    operationId: "decideCatalogImage",
    states: [
      {
        name: "an approval of an image waiting for review",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.deciding.fresh }),
        request: imageDecisionRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.deciding.replay }),
        request: imageDecisionRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "exact, on a family",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.review }),
        request: imageDecisionRequest("exact"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an image already approved",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.approved }),
        request: imageDecisionRequest("decided"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.review }),
        request: imageDecisionRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.review }),
        request: imageDecisionRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an image that isn't there",
        database: "answers",
        params: () => ({ image_id: random("img") }),
        request: imageDecisionRequest("fresh"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A revocation (cat §4.3; T64): no version changes; the entries and what each shows now.
    operationId: "revokeCatalogImage",
    states: [
      {
        name: "an approved image a published family shows",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.revoking.fresh }),
        request: imageRevocationRequest("fresh"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.revoking.replay }),
        request: imageRevocationRequest("replay"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a replacement that isn't approved",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.approved }),
        request: imageRevocationRequest("replacement"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an image that isn't approved",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.review }),
        request: imageRevocationRequest("unapproved"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "under another version",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.approved }),
        request: imageRevocationRequest("stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ image_id: planted(world).images.approved }),
        request: imageRevocationRequest("keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an image that isn't there",
        database: "answers",
        params: () => ({ image_id: random("img") }),
        request: imageRevocationRequest("fresh"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A draft's count of eligible branches (B07; ai §7.3; T65, T73): any account signed in to the app,
    // counting alone, naming no branch; Studio's sessions don't call the app's operations. Each cell
    // takes one of its account's 60 previews in ten minutes (0023).
    operationId: "previewIntent",
    states: [
      {
        name: "the catalog's variant, in Mes zones and the requests place",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: requestTerms(world) }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a product the catalog doesn't know, to a category's shops",
        database: "answers",
        request: ({ world }) => Promise.resolve({ body: requestTerms(world, inWords(world, "Une lampe de bureau")) }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "with an archived zone added",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: requestTerms(world, {
              extra_zone_ids: [planted(world).requests.zone, planted(world).shops.archived],
            }),
          }),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "a family never published",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: requestTerms(world, { product: { entry_id: planted(world).entries.draft, version: 1 } }),
          }),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
      {
        // Last: each person's account set at its limit of previews (60 in ten minutes), which
        // createIntent's first state sets back to none, since publications share it.
        name: "past the account's limit of previews",
        database: "answers",
        request: async ({ world, role }) => {
          if (isPerson(role)) await planted(world).readLimit(role, 60, "intent_preview");
          return { body: requestTerms(world) };
        },
        cells: byKind(UNAUTHENTICATED, self(429, "RATE_LIMITED"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Publishing a request (B07; spec §4; T8, T54, T65): any account signed in to the app publishes its
    // own, told to the branches the predicate admits; its budget, description and photos are its own
    // alone. Studio's sessions don't call the app's operations.
    operationId: "createIntent",
    states: [
      {
        name: "a request reaching the requests place, with a photo",
        database: "answers",
        request: async (context) => {
          // previewIntent's last state left each account at the limit publications share.
          if (isPerson(context.role)) await planted(context.world).readLimit(context.role, 0, "intent_preview");
          return publication("fresh")(context);
        },
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: publication("replay"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "the same key with another description",
        database: "answers",
        request: publication("mismatch"),
        cells: byKind(UNAUTHENTICATED, self(409, "IDEMPOTENCY_MISMATCH"), UNAUTHENTICATED),
      },
      {
        name: "reaching only zones where no branch is admitted",
        database: "answers",
        request: publication("nobody"),
        cells: byKind(UNAUTHENTICATED, self(409, "NO_ELIGIBLE_BRANCH"), UNAUTHENTICATED),
      },
      {
        name: "a product the catalog doesn't know, in the buyer's words, to a category's shops",
        database: "answers",
        request: publication("words"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "with an archived zone added",
        database: "answers",
        request: publication("archived"),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "with another account's photo",
        database: "answers",
        request: publication("foreign"),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: publication("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        // A request published from a Trouve-moi ça session (ai §4.3): the other buyer's own completes it;
        // anyone else's names a session that isn't theirs, NOT_FOUND, nothing published (T7).
        name: "naming the other buyer's guidance session",
        database: "answers",
        request: publication("guided"),
        cells: { ...byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED), "buyer.other": self(201) },
      },
      {
        // A shop's Mes produits session completes no request (T66): NOT_FOUND, its maker's too.
        name: "naming a shop's Mes produits session",
        database: "answers",
        request: publication("shopGuided"),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
      {
        // Nor does a search in Le Prix du Jour (T66), its buyer's too.
        name: "naming a search in Le Prix du Jour",
        database: "answers",
        request: publication("priceGuided"),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
      {
        // An account keeps ten requests open at most (FQ173): told to it alone, and nothing published. This state
        // opens the earlier ones again, for the rows that follow.
        name: "past the ten an account keeps open",
        database: "answers",
        request: publication("full"),
        cells: { ...byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED), "buyer.owner": self(409, "INTENT_LIMIT") },
      },
    ],
  },
  {
    // A request (B08; T7, T8): its buyer alone, with its budget and photos through URLs signed for
    // them; anyone else NOT_FOUND, as for a missing one.
    operationId: "getIntent",
    states: [
      {
        name: "the owning buyer's request, with a photo",
        database: "answers",
        params: intentAt("read"),
        cells: buyerCells(self(200)),
      },
      {
        // A request Studio removed (S05; FQ74): its buyer reads it removed, never why or who reported it.
        name: "the owning buyer's request Studio removed",
        database: "answers",
        params: intentAt("removed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's request past its expiry",
        database: "answers",
        params: intentAt("expired"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's closed request",
        database: "answers",
        params: intentAt("closed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's reserved request",
        database: "answers",
        params: intentAt("reserved"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's request in their own words, to a category's shops",
        database: "answers",
        params: intentAt("words"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's request",
        database: "answers",
        params: intentAt("other"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The caller's own requests (B08), without budgets or photos: each account's own, never another's; a
    // cursor among another's refused as no cursor at all.
    operationId: "listMyIntents",
    states: [
      {
        name: "each caller's own",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "each caller's own past their expiry",
        database: "answers",
        request: () => Promise.resolve({ query: { state: "expired" } }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor among another's requests",
        database: "answers",
        request: ({ world, role }) =>
          Promise.resolve({
            query: { cursor: planted(world).requests.intents[role === "buyer.owner" ? "other" : "read"] },
          }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // An edit (B08; spec §4, §28; T8, T26): its buyer alone, with If-Match; anyone else NOT_FOUND
    // before If-Match is read, as for a missing request (T7).
    operationId: "updateIntent",
    states: [
      {
        name: "a new budget, description and photo",
        database: "answers",
        params: intentAt("editing"),
        request: intentEdit("editing", "immaterial"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a new quantity, a new revision",
        database: "answers",
        params: intentAt("editing"),
        request: intentEdit("editing", "material"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a version the request hasn't reached",
        database: "answers",
        params: intentAt("editing"),
        request: intentEdit("editing", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: intentAt("editing"),
        request: intentEdit("editing", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "with another account's photo",
        database: "answers",
        params: intentAt("editing"),
        request: intentEdit("editing", "foreign"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "with a photo another request shows",
        database: "answers",
        params: intentAt("editing"),
        request: intentEdit("editing", "taken"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a request past its expiry",
        database: "answers",
        params: intentAt("expired"),
        request: intentEdit("expired", "immaterial"),
        cells: buyerCells(self(409, "INTENT_EXPIRED")),
      },
      {
        name: "a closed request",
        database: "answers",
        params: intentAt("closed"),
        request: intentEdit("closed", "immaterial"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's request",
        database: "answers",
        params: intentAt("other"),
        request: intentEdit("other", "immaterial"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        request: intentEdit("editing", "immaterial"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Extending a request (B08; spec §4; T1, T26, T54): its buyer alone, with a key and If-Match; anyone
    // else NOT_FOUND before either is read (T7).
    operationId: "renewIntent",
    states: [
      {
        name: "a request past its expiry",
        database: "answers",
        params: intentAt("lapsed"),
        request: async (context) => {
          // Its account keeps more than ten open, and a renewed one counts again (FQ173); closeIntent opens them again.
          await planted(context.world).roomToOpen("buyer.owner");
          return intentCommand("renewal", "lapsed", "fresh")(context);
        },
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: intentAt("lapsed"),
        request: intentCommand("renewal", "lapsed", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a version the request hasn't reached",
        database: "answers",
        params: intentAt("lapsed"),
        request: intentCommand("renewal", "lapsed", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: intentAt("lapsed"),
        request: intentCommand("renewal", "lapsed", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a reserved request",
        database: "answers",
        params: intentAt("reserved"),
        request: intentCommand("renewal", "reserved", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a closed request",
        database: "answers",
        params: intentAt("closed"),
        request: intentCommand("renewal", "closed", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's request",
        database: "answers",
        params: intentAt("other"),
        request: intentCommand("renewal", "other", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        request: intentCommand("renewal", "lapsed", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // What the buyer had on their page (B08; spec §18; T54): their own request alone, with a key; anyone else
    // NOT_FOUND before it is read, the shops whose offers and messages it names included (T7). An offer above
    // the budget, or on another's request, is left out and not told (T8).
    operationId: "markIntentSeen",
    states: [
      {
        name: "the owning buyer's request, naming an offer above its budget and another request's",
        database: "answers",
        params: intentAt("read"),
        request: seenMark("read", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: intentAt("read"),
        request: seenMark("read", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the other buyer's request, naming the owning buyer's offers",
        database: "answers",
        params: intentAt("other"),
        request: seenMark("other", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: intentAt("read"),
        request: seenMark("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        request: seenMark("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Closing a request (B08; spec §4; T54): its buyer alone, with a key and If-Match; anyone else
    // NOT_FOUND before either is read (T7).
    operationId: "closeIntent",
    states: [
      {
        name: "an active request",
        database: "answers",
        params: intentAt("closing"),
        request: async (context) => {
          await planted(context.world).reopened();
          return intentCommand("closure", "closing", "fresh")(context);
        },
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: intentAt("replayed"),
        request: intentCommand("closure", "replayed", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: intentAt("closing"),
        request: intentCommand("closure", "closing", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a closed request",
        database: "answers",
        params: intentAt("closed"),
        request: intentCommand("closure", "closed", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a reserved request",
        database: "answers",
        params: intentAt("reserved"),
        request: intentCommand("closure", "reserved", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        request: intentCommand("closure", "closing", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A buyer's new Trouve-moi ça session (B05; ai §4.1; T66): any account signed in to the app, for
    // itself, with the platform's workflow on (the world switches it on).
    operationId: "createIntentGuidance",
    states: [
      {
        name: "nothing chosen yet",
        database: "answers",
        request: sessionStart("fresh"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "from the catalog's variant",
        database: "answers",
        request: sessionStart("product"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "with an archived zone added",
        database: "answers",
        request: sessionStart("archived"),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: sessionStart("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A session (B05 / Reprise; T7, T8, T66): its buyer alone, with its budget; anyone else NOT_FOUND, as
    // for a missing one.
    operationId: "getIntentGuidance",
    states: [
      {
        name: "the owning buyer's open session",
        database: "answers",
        params: sessionAt("read"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's session past its expiry",
        database: "answers",
        params: sessionAt("expired"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's discarded session",
        database: "answers",
        params: sessionAt("discarded"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's session completed by a request",
        database: "answers",
        params: sessionAt("completed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's session",
        database: "answers",
        params: sessionAt("other"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "a shop's Mes produits session, its maker's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).shopGuidance.read }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a search in Le Prix du Jour, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).priceGuidance.read }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: () => ({ guidance_id: unknownId("aig") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The buyer's words (B05; ai §4.2; T54, T68): its buyer alone, with a key and If-Match; anyone else
    // NOT_FOUND before either is read (T7). The number in the words reaches no model, answer or log.
    operationId: "sendIntentGuidanceMessage",
    states: [
      {
        name: "words on the owning buyer's session",
        database: "answers",
        params: sessionAt("messaging"),
        request: sessionWords("messaging", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: sessionAt("messageReplay"),
        request: sessionWords("messageReplay", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a version the session hasn't reached",
        database: "answers",
        params: sessionAt("read"),
        request: sessionWords("read", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: sessionAt("read"),
        request: sessionWords("read", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: sessionAt("read"),
        request: sessionWords("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: sessionAt("expired"),
        request: sessionWords("expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: sessionAt("discarded"),
        request: sessionWords("discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's session",
        database: "answers",
        params: sessionAt("otherMessaging"),
        request: sessionWords("otherMessaging", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "a shop's Mes produits session, its maker's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).shopGuidance.read }),
        request: sessionWords("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a search in Le Prix du Jour, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).priceGuidance.read }),
        request: sessionWords("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: () => ({ guidance_id: unknownId("aig") }),
        request: sessionWords("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A tap (B05; ai §4.2; T8, T54): its buyer alone, with a key and If-Match; anyone else NOT_FOUND
    // before either is read (T7). The budget tapped is its buyer's alone.
    operationId: "answerIntentGuidance",
    states: [
      {
        name: "a budget on the owning buyer's session",
        database: "answers",
        params: sessionAt("answering"),
        request: sessionTap("answering", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: sessionAt("replayed"),
        request: sessionTap("replayed", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a version the session hasn't reached",
        database: "answers",
        params: sessionAt("read"),
        request: sessionTap("read", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: sessionAt("read"),
        request: sessionTap("read", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: sessionAt("read"),
        request: sessionTap("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: sessionAt("expired"),
        request: sessionTap("expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: sessionAt("discarded"),
        request: sessionTap("discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's session",
        database: "answers",
        params: sessionAt("otherAnswering"),
        request: sessionTap("otherAnswering", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "a shop's Mes produits session, its maker's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).shopGuidance.read }),
        request: sessionTap("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a search in Le Prix du Jour, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).priceGuidance.read }),
        request: sessionTap("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: () => ({ guidance_id: unknownId("aig") }),
        request: sessionTap("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A discard (ai §4.1; T54): its buyer alone, with a key; anyone else NOT_FOUND (T7).
    operationId: "discardIntentGuidance",
    states: [
      {
        name: "the owning buyer's open session",
        database: "answers",
        params: sessionAt("discarding"),
        request: sessionDiscard("discarding", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: sessionAt("discardReplay"),
        request: sessionDiscard("discardReplay", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a session already discarded",
        database: "answers",
        params: sessionAt("discarded"),
        request: sessionDiscard("discarded", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a session completed by a request",
        database: "answers",
        params: sessionAt("completed"),
        request: sessionDiscard("completed", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's session",
        database: "answers",
        params: sessionAt("otherDiscarding"),
        request: sessionDiscard("otherDiscarding", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "a shop's Mes produits session, its maker's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).shopGuidance.read }),
        request: sessionDiscard("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a search in Le Prix du Jour, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).priceGuidance.read }),
        request: sessionDiscard("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: () => ({ guidance_id: unknownId("aig") }),
        request: sessionDiscard("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The account's consent to cloud transcription (B05 / Consentement, B29 / Transcription vocale; ai §11.1;
    // FQ96): any account signed in to the app, its own; the guest and Studio's sessions UNAUTHENTICATED.
    operationId: "getVoiceConsent",
    states: [
      {
        name: "the caller's own consent",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Giving it (FQ96): for the disclosure in force alone, under a key, the caller's own.
    operationId: "recordVoiceConsent",
    states: [
      {
        name: "the disclosure in force",
        database: "answers",
        request: consentGiven(1),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "another disclosure",
        database: "answers",
        request: consentGiven(2),
        cells: byKind(UNAUTHENTICATED, self(409, "STATE_CONFLICT"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: consentGiven(1, true),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A recording's signed upload URL (B05 / Enregistrement; ai §11.1; T14, T15, T54): its session's buyer
    // alone, with a key; anyone else NOT_FOUND before the key is read (T7). The URL is its buyer's own, of
    // the recording's own place in the private bucket.
    operationId: "createIntentGuidanceRecording",
    states: [
      {
        name: "the owning buyer's open session",
        database: "answers",
        params: sessionAt("read"),
        request: recordingAsk("read", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: sessionAt("read"),
        request: recordingAsk("read", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "longer than 30 seconds",
        database: "answers",
        params: sessionAt("read"),
        request: recordingAsk("read", "long"),
        cells: buyerCells(self(422, "AUDIO_TOO_LONG")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: sessionAt("read"),
        request: recordingAsk("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: sessionAt("expired"),
        request: recordingAsk("expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: sessionAt("discarded"),
        request: recordingAsk("discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's session",
        database: "answers",
        params: sessionAt("other"),
        request: recordingAsk("other", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "a shop's Mes produits session, its maker's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).shopGuidance.read }),
        request: recordingAsk("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a search in Le Prix du Jour, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).priceGuidance.read }),
        request: recordingAsk("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: () => ({ guidance_id: unknownId("aig") }),
        request: recordingAsk("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A recording's transcription (B05 / Transcription; ai §11.1, §11.2; T13, T54, T68, T70): its session's
    // buyer alone, with a key; anyone else, another session's recording or a guessed one NOT_FOUND (T7).
    // The transcript is its buyer's alone, and the file goes as the transcription ends (ADR-060).
    operationId: "transcribeIntentGuidanceRecording",
    states: [
      {
        name: "the owning buyer's recording, its file there",
        database: "answers",
        params: recordingAt("read", "ready"),
        request: transcription("read", "ready", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: recordingAt("read", "replay"),
        request: transcription("read", "replay", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "no file yet",
        database: "answers",
        params: recordingAt("read", "unsent"),
        request: transcription("read", "unsent", "fresh"),
        cells: buyerCells(self(409, "MEDIA_NOT_READY")),
      },
      {
        name: "a file longer than 30 seconds",
        database: "answers",
        params: recordingAt("read", "long"),
        request: transcription("read", "long", "fresh"),
        cells: buyerCells(self(422, "AUDIO_TOO_LONG")),
      },
      {
        name: "nothing heard in it",
        database: "answers",
        params: recordingAt("read", "unclear"),
        request: transcription("read", "unclear", "fresh"),
        cells: buyerCells(self(422, "AUDIO_UNCLEAR")),
      },
      {
        name: "a recording already transcribed",
        database: "answers",
        params: recordingAt("read", "transcribed"),
        request: transcription("read", "transcribed", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a recording of another of the buyer's sessions",
        database: "answers",
        params: recordingAt("read", "elsewhere"),
        request: transcription("read", "elsewhere", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: recordingAt("expired", "expired"),
        request: transcription("expired", "expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: recordingAt("discarded", "discarded"),
        request: transcription("discarded", "discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's recording",
        database: "answers",
        params: recordingAt("other", "other"),
        request: transcription("other", "other", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: recordingAt("read", "unsent"),
        request: transcription("read", "unsent", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a shop's Mes produits recording, its maker's too (T66)",
        database: "answers",
        params: (world) => ({
          guidance_id: planted(world).shopGuidance.read,
          recording_id: planted(world).shopVoice.ready,
        }),
        request: transcription("read", "unsent", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a recording of a search in Le Prix du Jour, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({
          guidance_id: planted(world).priceGuidance.read,
          recording_id: planted(world).priceVoice.unsent,
        }),
        request: transcription("read", "unsent", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown recording",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).guidance.read, recording_id: unknownId("rec") }),
        request: transcription("read", "unsent", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A buyer's new search in Le Prix du Jour's words (B10; ai §4.1, §8.1; T66): any account signed in to the app, for
    // itself, with the platform's workflow on (the world switches it on).
    operationId: "createDailyPriceGuidance",
    states: [
      {
        name: "the zones of the planted prices",
        database: "answers",
        request: searchStart("fresh"),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "with an archived zone",
        database: "answers",
        request: searchStart("archived"),
        cells: byKind(UNAUTHENTICATED, self(422, "ZONE_NOT_ACTIVE"), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: searchStart("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A search (B10; T2, T7, T11, T66): its buyer alone, with the prices everyone reads; anyone else NOT_FOUND, as for a
    // missing one.
    operationId: "getDailyPriceGuidance",
    states: [
      {
        name: "the owning buyer's search, where one of its two packs' prices counts",
        database: "answers",
        params: searchAt("read"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's search past its expiry",
        database: "answers",
        params: searchAt("expired"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's discarded search",
        database: "answers",
        params: searchAt("discarded"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's search",
        database: "answers",
        params: searchAt("other"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      ...notSearches.map(({ name, id }) => ({
        name,
        database: "answers" as const,
        params: (world: World) => ({ guidance_id: id(world) }),
        cells: buyerCells(NOT_FOUND_SELF),
      })),
    ],
  },
  {
    // The buyer's words (B10; ai §4.2; T54, T68): its buyer alone, with a key and If-Match; anyone else NOT_FOUND before
    // either is read (T7). The number in the words reaches no model, answer or log.
    operationId: "sendDailyPriceGuidanceMessage",
    states: [
      {
        name: "words on the owning buyer's search",
        database: "answers",
        params: searchAt("messaging"),
        request: searchWords("messaging", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: searchAt("messageReplay"),
        request: searchWords("messageReplay", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a version the search hasn't reached",
        database: "answers",
        params: searchAt("read"),
        request: searchWords("read", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: searchAt("read"),
        request: searchWords("read", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: searchAt("read"),
        request: searchWords("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a search past its expiry",
        database: "answers",
        params: searchAt("expired"),
        request: searchWords("expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded search",
        database: "answers",
        params: searchAt("discarded"),
        request: searchWords("discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's search",
        database: "answers",
        params: searchAt("otherMessaging"),
        request: searchWords("otherMessaging", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      ...notSearches.map(({ name, id }) => ({
        name,
        database: "answers" as const,
        params: (world: World) => ({ guidance_id: id(world) }),
        request: searchWords("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      })),
    ],
  },
  {
    // A tap (B10; ai §4.2; T54): its buyer alone, with a key and If-Match; anyone else NOT_FOUND before either is read (T7).
    operationId: "answerDailyPriceGuidance",
    states: [
      {
        name: "a tap on the owning buyer's search",
        database: "answers",
        params: searchAt("answering"),
        request: searchTap("answering", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: searchAt("replayed"),
        request: searchTap("replayed", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a name with a number in it",
        database: "answers",
        params: searchAt("read"),
        request: searchNamed("read"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a version the search hasn't reached",
        database: "answers",
        params: searchAt("read"),
        request: searchTap("read", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: searchAt("read"),
        request: searchTap("read", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: searchAt("read"),
        request: searchTap("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a search past its expiry",
        database: "answers",
        params: searchAt("expired"),
        request: searchTap("expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded search",
        database: "answers",
        params: searchAt("discarded"),
        request: searchTap("discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's search",
        database: "answers",
        params: searchAt("otherAnswering"),
        request: searchTap("otherAnswering", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      ...notSearches.map(({ name, id }) => ({
        name,
        database: "answers" as const,
        params: (world: World) => ({ guidance_id: id(world) }),
        request: searchTap("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      })),
    ],
  },
  {
    // A discard (ai §4.1; T54): its buyer alone, with a key; anyone else NOT_FOUND (T7).
    operationId: "discardDailyPriceGuidance",
    states: [
      {
        name: "a discard on the owning buyer's search",
        database: "answers",
        params: searchAt("discarding"),
        request: searchDiscard("discarding", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: searchAt("discardReplay"),
        request: searchDiscard("discardReplay", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: searchAt("read"),
        request: searchDiscard("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a search already discarded",
        database: "answers",
        params: searchAt("discarded"),
        request: searchDiscard("discarded", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the other buyer's search",
        database: "answers",
        params: searchAt("otherDiscarding"),
        request: searchDiscard("otherDiscarding", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      ...notSearches.map(({ name, id }) => ({
        name,
        database: "answers" as const,
        params: (world: World) => ({ guidance_id: id(world) }),
        request: searchDiscard("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      })),
    ],
  },
  {
    // A recording's signed upload URL (B10; ai §11.1; T14, T15, T54): its search's buyer alone, with a key; anyone else
    // NOT_FOUND before the key is read (T7).
    operationId: "createDailyPriceGuidanceRecording",
    states: [
      {
        name: "the owning buyer's open search",
        database: "answers",
        params: searchAt("read"),
        request: searchRecording("read", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: searchAt("read"),
        request: searchRecording("read", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "longer than 30 seconds",
        database: "answers",
        params: searchAt("read"),
        request: searchRecording("read", "fresh", 30_001),
        cells: buyerCells(self(422, "AUDIO_TOO_LONG")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: searchAt("read"),
        request: searchRecording("read", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a search past its expiry",
        database: "answers",
        params: searchAt("expired"),
        request: searchRecording("expired", "fresh"),
        cells: buyerCells(self(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded search",
        database: "answers",
        params: searchAt("discarded"),
        request: searchRecording("discarded", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the other buyer's search",
        database: "answers",
        params: searchAt("other"),
        request: searchRecording("other", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      ...notSearches.map(({ name, id }) => ({
        name,
        database: "answers" as const,
        params: (world: World) => ({ guidance_id: id(world) }),
        request: searchRecording("read", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      })),
    ],
  },
  {
    // A recording's transcription (B10; ai §11.1, §11.2; T13, T54, T68, T70): its search's buyer alone, with a key;
    // anyone else, another search's recording or a guessed one NOT_FOUND (T7).
    operationId: "transcribeDailyPriceGuidanceRecording",
    states: [
      {
        name: "the owning buyer's recording, its file there",
        database: "answers",
        params: searchRecordingAt("read", "ready"),
        request: searchTranscription("read", "ready", "fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: searchRecordingAt("read", "replay"),
        request: searchTranscription("read", "replay", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "no file yet",
        database: "answers",
        params: searchRecordingAt("read", "unsent"),
        request: searchTranscription("read", "unsent", "fresh"),
        cells: buyerCells(self(409, "MEDIA_NOT_READY")),
      },
      {
        name: "a recording of another of the buyer's searches",
        database: "answers",
        params: searchRecordingAt("read", "elsewhere"),
        request: searchTranscription("read", "elsewhere", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the other buyer's recording",
        database: "answers",
        params: searchRecordingAt("other", "other"),
        request: searchTranscription("other", "other", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: searchRecordingAt("read", "unsent"),
        request: searchTranscription("read", "unsent", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a Trouve-moi ça recording, its buyer's too (T66)",
        database: "answers",
        params: (world) => ({
          guidance_id: planted(world).guidance.read,
          recording_id: planted(world).voice.unsent,
        }),
        request: searchTranscription("read", "unsent", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown recording",
        database: "answers",
        params: (world) => ({ guidance_id: planted(world).priceGuidance.read, recording_id: unknownId("rec") }),
        request: searchTranscription("read", "unsent", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A shop's Mes produits search session (M07; ai §3, §19; cat §5.2; T65 to T67): whoever holds a catalog
    // task at the branch (the owner, a manager, a sales clerk), with the platform's workflow on (the world
    // switches it on); its cashier and finance FORBIDDEN; anyone else NOT_FOUND, as for a missing branch.
    operationId: "createProductSelectionGuidance",
    states: [
      {
        name: "nothing chosen, at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: shopStart("fresh"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "within an offered category",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: shopStart("category"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: shopStart("replay"),
        cells: proposerCells(ofBranch(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        request: shopStart("keyless"),
        cells: proposerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: shopStart("fresh"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A session (M07 / Reprise; T7, T66): its maker alone, at its own branch; the branch's staff without a
    // catalog task FORBIDDEN; anyone else, a colleague who holds one too, NOT_FOUND, as for a missing one.
    operationId: "getProductSelectionGuidance",
    states: [
      {
        name: "the first branch's clerk's open session",
        database: "answers",
        params: shopSessionAt("read"),
        cells: shopSessionCells("read", ofBranch(200)),
      },
      {
        name: "its session past its expiry",
        database: "answers",
        params: shopSessionAt("expired"),
        cells: shopSessionCells("expired", ofBranch(200)),
      },
      {
        name: "its discarded session",
        database: "answers",
        params: shopSessionAt("discarded"),
        cells: shopSessionCells("discarded", ofBranch(200)),
      },
      {
        name: "the competitor's clerk's session",
        database: "answers",
        params: shopSessionAt("competitor"),
        cells: shopSessionCells("competitor", ofBranch(200)),
      },
      {
        name: "the competitor's session read at the first branch",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.branch,
          guidance_id: planted(world).shopGuidance.competitor,
        }),
        cells: shopSessionCells("read", NOT_FOUND_PRO),
      },
      {
        name: "a buyer's Trouve-moi ça session read at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: planted(world).guidance.read }),
        cells: shopSessionCells("read", NOT_FOUND_PRO),
      },
      {
        name: "a buyer's search in Le Prix du Jour read at the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: planted(world).priceGuidance.read }),
        cells: shopSessionCells("read", NOT_FOUND_PRO),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: unknownId("aig") }),
        cells: shopSessionCells("read", NOT_FOUND_PRO),
      },
    ],
  },
  {
    // The shop's words (M07; ai §4.2; T54, T67, T68): its maker alone, with a key and If-Match; anyone else
    // refused before either is read (T7). The number in the words reaches no model, answer or log.
    operationId: "sendProductSelectionGuidanceMessage",
    states: [
      {
        name: "words on the first branch's clerk's session",
        database: "answers",
        params: shopSessionAt("messaging"),
        request: shopWords("messaging", "fresh"),
        cells: shopSessionCells("messaging", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: shopSessionAt("messageReplay"),
        request: shopWords("messageReplay", "replay"),
        cells: shopSessionCells("messageReplay", ofBranch(201)),
      },
      {
        name: "a version the session hasn't reached",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopWords("read", "stale"),
        cells: shopSessionCells("read", ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopWords("read", "unmatched"),
        cells: shopSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopWords("read", "keyless"),
        cells: shopSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: shopSessionAt("expired"),
        request: shopWords("expired", "fresh"),
        cells: shopSessionCells("expired", ofBranch(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: shopSessionAt("discarded"),
        request: shopWords("discarded", "fresh"),
        cells: shopSessionCells("discarded", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the competitor's clerk's session",
        database: "answers",
        params: shopSessionAt("competitorMessaging"),
        request: shopWords("competitorMessaging", "fresh"),
        cells: shopSessionCells("competitorMessaging", ofBranch(201)),
      },
    ],
  },
  {
    // A tap (M07; ai §4.2; T54, T67): its maker alone, with a key and If-Match; anyone else refused before
    // either is read (T7). Registering stays registerBranchProducts's.
    operationId: "answerProductSelectionGuidance",
    states: [
      {
        name: "a condition on the first branch's clerk's session",
        database: "answers",
        params: shopSessionAt("answering"),
        request: shopTap("answering", "fresh"),
        cells: shopSessionCells("answering", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: shopSessionAt("replayed"),
        request: shopTap("replayed", "replay"),
        cells: shopSessionCells("replayed", ofBranch(201)),
      },
      {
        name: "a version the session hasn't reached",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopTap("read", "stale"),
        cells: shopSessionCells("read", ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopTap("read", "unmatched"),
        cells: shopSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopTap("read", "keyless"),
        cells: shopSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: shopSessionAt("expired"),
        request: shopTap("expired", "fresh"),
        cells: shopSessionCells("expired", ofBranch(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: shopSessionAt("discarded"),
        request: shopTap("discarded", "fresh"),
        cells: shopSessionCells("discarded", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the competitor's clerk's session",
        database: "answers",
        params: shopSessionAt("competitorAnswering"),
        request: shopTap("competitorAnswering", "fresh"),
        cells: shopSessionCells("competitorAnswering", ofBranch(201)),
      },
    ],
  },
  {
    // A recording's signed upload URL (M07 / Enregistrement; ai §11.1; T14, T15, T54): its session's maker
    // alone, with a key; anyone else refused before the key is read (T7). The URL is the maker's own, of the
    // recording's own place in the private bucket.
    operationId: "createProductSelectionRecording",
    states: [
      {
        name: "the first branch's clerk's open session",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopRecordingAsk("read", "fresh"),
        cells: shopSessionCells("read", self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopRecordingAsk("read", "replay"),
        cells: shopSessionCells("read", self(201)),
      },
      {
        name: "longer than 30 seconds",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopRecordingAsk("read", "long"),
        cells: shopSessionCells("read", self(422, "AUDIO_TOO_LONG")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: shopSessionAt("read"),
        request: shopRecordingAsk("read", "keyless"),
        cells: shopSessionCells("read", self(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: shopSessionAt("expired"),
        request: shopRecordingAsk("expired", "fresh"),
        cells: shopSessionCells("expired", self(409, "SESSION_EXPIRED")),
      },
      {
        name: "the competitor's clerk's session",
        database: "answers",
        params: shopSessionAt("competitor"),
        request: shopRecordingAsk("competitor", "fresh"),
        cells: shopSessionCells("competitor", self(201)),
      },
    ],
  },
  {
    // A recording's transcription (M07 / Transcription; ai §11.1, §11.2; T13, T54, T68, T70): its session's
    // maker alone, with a key; anyone else, another session's recording or a guessed one refused or
    // NOT_FOUND (T7). The transcript is the maker's alone, and the file goes as the transcription ends.
    operationId: "transcribeProductSelectionRecording",
    states: [
      {
        name: "the first branch's clerk's recording, its file there",
        database: "answers",
        params: shopRecordingAt("read", "ready"),
        request: shopTranscription("read", "ready", "fresh"),
        cells: shopSessionCells("read", self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: shopRecordingAt("read", "replay"),
        request: shopTranscription("read", "replay", "replay"),
        cells: shopSessionCells("read", self(201)),
      },
      {
        name: "no file yet",
        database: "answers",
        params: shopRecordingAt("read", "unsent"),
        request: shopTranscription("read", "unsent", "fresh"),
        cells: shopSessionCells("read", self(409, "MEDIA_NOT_READY")),
      },
      {
        name: "a recording already transcribed",
        database: "answers",
        params: shopRecordingAt("read", "transcribed"),
        request: shopTranscription("read", "transcribed", "fresh"),
        cells: shopSessionCells("read", self(409, "STATE_CONFLICT")),
      },
      {
        name: "a recording of another of the clerk's sessions",
        database: "answers",
        params: shopRecordingAt("read", "elsewhere"),
        request: shopTranscription("read", "elsewhere", "fresh"),
        cells: shopSessionCells("read", NOT_FOUND_SELF),
      },
      {
        name: "the competitor's clerk's recording",
        database: "answers",
        params: shopRecordingAt("competitor", "competitor"),
        request: shopTranscription("competitor", "competitor", "fresh"),
        cells: shopSessionCells("competitor", self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: shopRecordingAt("read", "unsent"),
        request: shopTranscription("read", "unsent", "keyless"),
        cells: shopSessionCells("read", self(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A discard (ai §4.1; T54): its maker alone, with a key; anyone else refused (T7).
    operationId: "discardProductSelectionGuidance",
    states: [
      {
        name: "the first branch's clerk's open session",
        database: "answers",
        params: shopSessionAt("discarding"),
        request: shopDiscard("discarding", "fresh"),
        cells: shopSessionCells("discarding", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: shopSessionAt("discardReplay"),
        request: shopDiscard("discardReplay", "replay"),
        cells: shopSessionCells("discardReplay", ofBranch(201)),
      },
      {
        name: "a session already discarded",
        database: "answers",
        params: shopSessionAt("discarded"),
        request: shopDiscard("discarded", "fresh"),
        cells: shopSessionCells("discarded", ofBranch(201)),
      },
      {
        name: "the competitor's clerk's session",
        database: "answers",
        params: shopSessionAt("competitorDiscarding"),
        request: shopDiscard("competitorDiscarding", "fresh"),
        cells: shopSessionCells("competitorDiscarding", ofBranch(201)),
      },
    ],
  },
  {
    // A shop's guidance on a lead's private offer (M06; ai §7.2; T8, T20, T65 to T68), as `createOffer`
    // stands on the lead: the sales clerk of a branch the predicate admits, with the platform's workflow on
    // (the world switches it on); a request it can't read NOT_FOUND exactly as a missing one; one it offered
    // on that no longer admits it STATE_CONFLICT (FQ69). The session holds no budget or buyer (T8).
    operationId: "createOfferGuidance",
    states: [
      {
        name: "an open request, at the requests place's branch",
        database: "answers",
        params: offerLeadAt("place", "read"),
        request: offerStart("fresh", "place", "read"),
        cells: offerCells("place", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: offerLeadAt("place", "read"),
        request: offerStart("replay", "place", "read"),
        cells: offerCells("place", ofBranch(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: offerLeadAt("place", "read"),
        request: offerStart("keyless", "place", "read"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the other buyer's request, at the rival's branch",
        database: "answers",
        params: offerLeadAt("rival", "other"),
        request: offerStart("fresh", "rival", "other"),
        cells: offerCells("rival", ofBranch(201)),
      },
      {
        name: "a request its buyer revised since the place's offer, at its current revision",
        database: "answers",
        params: offerLeadAt("place", "reconfirm"),
        request: offerStart("fresh", "place", "reconfirm"),
        cells: offerCells("place", ofBranch(201)),
      },
      {
        name: "a request its buyer closed, the branch never having offered",
        database: "answers",
        params: offerLeadAt("place", "closed"),
        request: offerStart("fresh", "place", "closed"),
        cells: shopCells({}),
      },
      {
        name: "a request its buyer revised past the registration the branch offered from",
        database: "answers",
        params: offerLeadAt("seller.offer_holder_lost_eligibility", "revised"),
        request: offerStart("fresh", "seller.offer_holder_lost_eligibility", "revised"),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "an open request, at the world's first branch, which no request admits",
        database: "answers",
        params: offerLeadAt("first", "read"),
        request: offerStart("fresh", "first", "read"),
        cells: leadCells("first", NOT_FOUND_PRO),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, intent_id: unknownId("int") }),
        request: offerStart("fresh", "place", "read"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A session (M06; T7, T10, T66): its maker alone, at its own branch, while the branch can read the lead,
    // ended for it too (FQ69); anyone else, another shop's clerk on the same lead too, NOT_FOUND.
    operationId: "getOfferGuidance",
    states: [
      {
        name: "the place's clerk's session, its draft's price theirs alone",
        database: "answers",
        params: offerSessionAt("read"),
        cells: offerSessionCells("read", ofBranch(200)),
      },
      {
        name: "its session past its expiry",
        database: "answers",
        params: offerSessionAt("expired"),
        cells: offerSessionCells("expired", ofBranch(200)),
      },
      {
        name: "its discarded session",
        database: "answers",
        params: offerSessionAt("discarded"),
        cells: offerSessionCells("discarded", ofBranch(200)),
      },
      {
        name: "its session on a revision the request has left",
        database: "answers",
        params: offerSessionAt("stale"),
        cells: offerSessionCells("stale", ofBranch(200)),
      },
      {
        name: "a session on a lead that ended for the branch that offered",
        database: "answers",
        params: offerSessionAt("ended"),
        cells: offerSessionCells("ended", ofBranch(200)),
      },
      {
        name: "its session on a request closed, the branch never having offered",
        database: "answers",
        params: offerSessionAt("unread"),
        cells: shopCells({}),
      },
      {
        name: "the rival's clerk's session on the same lead",
        database: "answers",
        params: offerSessionAt("competitor"),
        cells: offerSessionCells("competitor", ofBranch(200)),
      },
      {
        name: "the rival's session read at the place's branch",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).requests.branch,
          guidance_id: planted(world).offerSessions.competitor,
        }),
        cells: shopCells({}),
      },
      {
        name: "a Mes produits session read as an offer's",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: planted(world).shopGuidance.read }),
        cells: shopSessionCells("read", NOT_FOUND_PRO),
      },
      {
        name: "a buyer's search in Le Prix du Jour read as an offer's",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, guidance_id: planted(world).priceGuidance.read }),
        cells: shopSessionCells("read", NOT_FOUND_PRO),
      },
      {
        name: "an unknown session",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, guidance_id: unknownId("aig") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // The shop's words about its offer (M06; ai §4.2; T8, T54, T67, T68): its maker alone, with a key and
    // If-Match, on the lead at the session's revision; anyone else refused before either is read (T7). The
    // number in the words reaches no model, answer or log.
    operationId: "sendOfferGuidanceMessage",
    states: [
      {
        name: "words on the place's clerk's session",
        database: "answers",
        params: offerSessionAt("messaging"),
        request: offerWords("messaging", "fresh"),
        cells: offerSessionCells("messaging", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: offerSessionAt("messageReplay"),
        request: offerWords("messageReplay", "replay"),
        cells: offerSessionCells("messageReplay", ofBranch(201)),
      },
      {
        name: "a version the session hasn't reached",
        database: "answers",
        params: offerSessionAt("read"),
        request: offerWords("read", "stale"),
        cells: offerSessionCells("read", ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: offerSessionAt("read"),
        request: offerWords("read", "unmatched"),
        cells: offerSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: offerSessionAt("read"),
        request: offerWords("read", "keyless"),
        cells: offerSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: offerSessionAt("expired"),
        request: offerWords("expired", "fresh"),
        cells: offerSessionCells("expired", ofBranch(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: offerSessionAt("discarded"),
        request: offerWords("discarded", "fresh"),
        cells: offerSessionCells("discarded", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a session on a revision the request has left",
        database: "answers",
        params: offerSessionAt("stale"),
        request: offerWords("stale", "fresh"),
        cells: offerSessionCells("stale", ofBranch(409, "OFFER_STALE")),
      },
      {
        name: "a session on a lead that ended for the branch that offered",
        database: "answers",
        params: offerSessionAt("ended"),
        request: offerWords("ended", "fresh"),
        cells: offerSessionCells("ended", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the rival's clerk's session on the same lead",
        database: "answers",
        params: offerSessionAt("competitorMessaging"),
        request: offerWords("competitorMessaging", "fresh"),
        cells: offerSessionCells("competitorMessaging", ofBranch(201)),
      },
      ...offerElsewhere((which) => offerWords(which, "fresh")),
    ],
  },
  {
    // A tap on M06's form (ai §4.2; T1, T8, T54, T67): its maker alone, with a key and If-Match, on the lead
    // at the session's revision; anyone else refused before either is read (T7). Sending stays createOffer's.
    operationId: "answerOfferGuidance",
    states: [
      {
        name: "a warranty on the place's clerk's session",
        database: "answers",
        params: offerSessionAt("answering"),
        request: offerTap("answering", "fresh"),
        cells: offerSessionCells("answering", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: offerSessionAt("replayed"),
        request: offerTap("replayed", "replay"),
        cells: offerSessionCells("replayed", ofBranch(201)),
      },
      {
        name: "a version the session hasn't reached",
        database: "answers",
        params: offerSessionAt("read"),
        request: offerTap("read", "stale"),
        cells: offerSessionCells("read", ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: offerSessionAt("read"),
        request: offerTap("read", "unmatched"),
        cells: offerSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: offerSessionAt("read"),
        request: offerTap("read", "keyless"),
        cells: offerSessionCells("read", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a session past its expiry",
        database: "answers",
        params: offerSessionAt("expired"),
        request: offerTap("expired", "fresh"),
        cells: offerSessionCells("expired", ofBranch(409, "SESSION_EXPIRED")),
      },
      {
        name: "a discarded session",
        database: "answers",
        params: offerSessionAt("discarded"),
        request: offerTap("discarded", "fresh"),
        cells: offerSessionCells("discarded", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a session on a revision the request has left",
        database: "answers",
        params: offerSessionAt("stale"),
        request: offerTap("stale", "fresh"),
        cells: offerSessionCells("stale", ofBranch(409, "OFFER_STALE")),
      },
      {
        name: "a session on a lead that ended for the branch that offered",
        database: "answers",
        params: offerSessionAt("ended"),
        request: offerTap("ended", "fresh"),
        cells: offerSessionCells("ended", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the rival's clerk's session on the same lead",
        database: "answers",
        params: offerSessionAt("competitorAnswering"),
        request: offerTap("competitorAnswering", "fresh"),
        cells: offerSessionCells("competitorAnswering", ofBranch(201)),
      },
      ...offerElsewhere((which) => offerTap(which, "fresh")),
    ],
  },
  {
    // A discard (ai §4.1; T54): its maker alone, with a key, while the branch can read the lead, ended for
    // it too (FQ69); anyone else refused (T7).
    operationId: "discardOfferGuidance",
    states: [
      {
        name: "the place's clerk's open session",
        database: "answers",
        params: offerSessionAt("discarding"),
        request: offerDiscard("discarding", "fresh"),
        cells: offerSessionCells("discarding", ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: offerSessionAt("discardReplay"),
        request: offerDiscard("discardReplay", "replay"),
        cells: offerSessionCells("discardReplay", ofBranch(201)),
      },
      {
        name: "a session already discarded",
        database: "answers",
        params: offerSessionAt("discarded"),
        request: offerDiscard("discarded", "fresh"),
        cells: offerSessionCells("discarded", ofBranch(201)),
      },
      {
        name: "a session on a lead that ended for the branch that offered",
        database: "answers",
        params: offerSessionAt("endedDiscarding"),
        request: offerDiscard("endedDiscarding", "fresh"),
        cells: offerSessionCells("endedDiscarding", ofBranch(201)),
      },
      {
        name: "a session past its expiry, answered as it is",
        database: "answers",
        params: offerSessionAt("expired"),
        request: offerDiscard("expired", "fresh"),
        cells: offerSessionCells("expired", ofBranch(201)),
      },
      {
        name: "a session on a revision the request has left",
        database: "answers",
        params: offerSessionAt("stale"),
        request: offerDiscard("stale", "fresh"),
        cells: offerSessionCells("stale", ofBranch(201)),
      },
      ...offerElsewhere((which) => offerDiscard(which, "fresh")),
    ],
  },
  {
    // A session on a plan's terms (M13; ai §10.1; T20, T66, T67): whoever publishes at the branch, its owner or a
    // manager, with the shops' workflow on; its other staff FORBIDDEN; anyone else NOT_FOUND.
    operationId: "createCampaignGuidance",
    states: [
      ...(
        [
          ["at the first branch", "fresh", ofBranch(201)],
          ["the same key and body again", "replay", ofBranch(201)],
          ["no Idempotency-Key", "keyless", ofBranch(422, "INVALID_REQUEST")],
        ] as const
      ).map(([name, kind, allowed]): State => ({
        name,
        database: "answers",
        params: leadAt("first"),
        request: planStart(kind),
        cells: managerCells(allowed),
      })),
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: planStart("fresh"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Read again (T7, T66): its maker alone, however it ended; what they said reaches nobody else.
    operationId: "getCampaignGuidance",
    states: [
      ...(["read", "expired", "discarded"] as const).map((which): State => ({
        name: `the manager's session (${which})`,
        database: "answers",
        params: planSessionAt(which),
        cells: planSessionCells("staff.manager", ofBranch(200)),
      })),
      {
        name: "the owner's session",
        database: "answers",
        params: planSessionAt("owner"),
        cells: planSessionCells("staff.owner", ofBranch(200)),
      },
      ...planElsewhere(),
    ],
  },
  {
    // The shop's words (M13; T54, T67, T68): its maker alone, with a key and If-Match; anyone else refused before
    // either is read (T7). The number in the words reaches no model, answer or log.
    operationId: "sendCampaignGuidanceMessage",
    states: [
      ...(
        [
          ["words on the manager's session", "messaging", "fresh", ofBranch(201)],
          ["the same key again", "messageReplay", "replay", ofBranch(201)],
          ["a version the session hasn't reached", "read", "stale", ofBranch(409, "VERSION_CONFLICT")],
          ["no If-Match", "read", "unmatched", ofBranch(422, "INVALID_REQUEST")],
          ["no Idempotency-Key", "read", "keyless", ofBranch(422, "INVALID_REQUEST")],
          ["a session past its expiry", "expired", "fresh", ofBranch(409, "SESSION_EXPIRED")],
          ["a discarded session", "discarded", "fresh", ofBranch(409, "STATE_CONFLICT")],
        ] as const
      ).map(([name, which, kind, allowed]): State => ({
        name,
        database: "answers",
        params: planSessionAt(which),
        request: planWords(which, kind),
        cells: planSessionCells("staff.manager", allowed),
      })),
      ...planElsewhere((which) => planWords(which, "fresh")),
    ],
  },
  {
    // Its end (T54): its maker alone, with a key; one already ended answers as it is.
    operationId: "discardCampaignGuidance",
    states: [
      ...(
        [
          ["the manager's open session", "discarding", "fresh"],
          ["the same key again", "discardReplay", "replay"],
          ["a session already discarded", "discarded", "fresh"],
          ["a session past its expiry, answered as it is", "expired", "fresh"],
        ] as const
      ).map(([name, which, kind]): State => ({
        name,
        database: "answers",
        params: planSessionAt(which),
        request: planDiscard(which, kind),
        cells: planSessionCells("staff.manager", ofBranch(201)),
      })),
      ...planElsewhere((which) => planDiscard(which, "fresh")),
    ],
  },
  {
    // Withdrawing the consent (B29 / Transcription vocale; FQ96; ADR-060): any account signed in to the app,
    // its own. The last of the voice rows: it withdraws each caller's consent, so none after it records.
    operationId: "withdrawVoiceConsent",
    states: [
      {
        name: "the caller's own consent",
        database: "answers",
        request: () => Promise.resolve({ body: {}, headers: keyed(false).headers }),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: () => Promise.resolve({ body: {}, headers: {} }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A signed upload URL for one of the caller's own photos (B07; T14, T54): any account signed in to
    // the app, for its own upload, naming no merchant.
    operationId: "createMyUpload",
    states: [
      {
        name: "a request photo",
        database: "answers",
        request: () =>
          Promise.resolve({
            body: { purpose: "request_photo", content_type: "image/jpeg", byte_size: 120_000 },
            headers: keyed(false).headers,
          }),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: () =>
          Promise.resolve({ body: { purpose: "request_photo", content_type: "image/jpeg", byte_size: 120_000 } }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A buyer's upload's state (B07; T7, T14): its uploader alone, never a URL; a shop's upload read
    // here is missing, for its uploader too.
    operationId: "getMyUpload",
    states: [
      {
        name: "the owning buyer's request photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).requests.photo }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's photo still waiting for its check",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).requests.pendingPhoto }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owning buyer's photo the check refused",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).requests.rejectedPhoto }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the owner's ready branch photo",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).shops.uploads.ownerReady }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "an unknown upload",
        database: "answers",
        params: () => ({ upload_id: unknownId("upl") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A branch's Demandes (M05; spec §5, §18; T7, T8, T65): the requests the predicate admits the branch
    // to now, for its staff who may answer requests (FQ35), never a budget, a buyer or another branch's
    // registrations; a dispatch grants nothing, so the world's first branch, told of every request but
    // admitted to none, lists none. Anyone else NOT_FOUND, as for a missing branch. A hundred to a page,
    // so the world's own requests show beside those the run's publications made.
    operationId: "listLeads",
    states: [
      {
        name: "the requests place's branch",
        database: "answers",
        params: leadAt("place"),
        request: () => Promise.resolve({ query: { limit: "100" } }),
        cells: leadCells("place", ofLead(200)),
      },
      {
        name: "the rival's branch in the requests place",
        database: "answers",
        params: leadAt("rival"),
        request: () => Promise.resolve({ query: { limit: "100" } }),
        cells: leadCells("rival", ofLead(200)),
      },
      {
        name: "the world's first branch, which no request admits",
        database: "answers",
        params: leadAt("first"),
        cells: leadCells("first", ofLead(200)),
      },
      // Each catalog seller role's branch, one term short of the request naming their family: its sales
      // clerk lists none of the world's requests (TECH-DESIGN section 9; CAT-01 to CAT-03), but for the one whose
      // product lacks an attribute, which lists those sent to its category's shops (ADR-094).
      ...CATALOG_SELLERS.map((role): State => ({
        name: `${role}'s branch`,
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.sellers[role] }),
        request: () => Promise.resolve({ query: { limit: "100" } }),
        cells: shopCells({ [role]: ofLead(200) }),
      })),
      // Slice 4's shops' branches: each admitted to the world's open requests; the offer holder's lists the
      // request its buyer revised past its registration too, ended at the revision its offer answered (FQ69).
      ...OFFER_SELLERS.map((role): State => ({
        name: `${role}'s branch`,
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.offerShops[role].branch }),
        request: () => Promise.resolve({ query: { limit: "100" } }),
        cells: shopCells({ [role]: ofLead(200) }),
      })),
      {
        name: "seller.offer_holder_lost_eligibility's ended leads",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).requests.offerShops["seller.offer_holder_lost_eligibility"].branch,
        }),
        request: () => Promise.resolve({ query: { state: "ended" } }),
        cells: shopCells({ "seller.offer_holder_lost_eligibility": ofLead(200) }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A lead (M06; spec §5; T7, T8, T10, T65): the request as the branch reads it while the predicate
    // admits it, its description and photos (through URLs signed for the reader) but never its budget or
    // buyer; a request it doesn't admit the branch to, closed, past its expiry or reserved, NOT_FOUND
    // exactly as a missing one.
    operationId: "getLead",
    states: [
      {
        name: "an open request with a photo, at the requests place's branch",
        database: "answers",
        params: leadAt("place", "read"),
        cells: leadCells("place", ofLead(200)),
      },
      {
        // Sent to a category's shops, in the buyer's words (ADR-094): a branch with a product of that category reads
        // it, never the budget; and each catalog seller role's branch below, short of a term it still has to meet.
        name: "a request to a category's shops, at the requests place's branch",
        database: "answers",
        params: leadAt("place", "words"),
        cells: leadCells("place", ofLead(200)),
      },
      ...CATALOG_SELLERS.map((role): State => ({
        name: `a request to a category's shops, at ${role}'s branch`,
        database: "answers",
        params: wordsAt(role),
        cells: shopCells(CATEGORY_READERS.includes(role) ? { [role]: ofLead(200) } : {}),
      })),
      {
        // A request Studio removed (S05; FQ69): the branch that offered reads its lead ended, never who
        // reported it or why; a branch that never offered, none.
        name: "a request Studio removed, at the requests place's branch, which offered",
        database: "answers",
        params: leadAt("place", "removed"),
        cells: leadCells("place", ofLead(200)),
      },
      {
        name: "the other buyer's request, at the rival's branch",
        database: "answers",
        params: leadAt("rival", "other"),
        cells: leadCells("rival", ofLead(200)),
      },
      {
        name: "a request renewed after its expiry",
        database: "answers",
        params: leadAt("place", "lapsed"),
        cells: leadCells("place", ofLead(200)),
      },
      {
        name: "a request its buyer's edits revised, with their description and photo",
        database: "answers",
        params: leadAt("place", "editing"),
        cells: leadCells("place", ofLead(200)),
      },
      {
        name: "a request its buyer closed",
        database: "answers",
        params: leadAt("place", "closing"),
        cells: shopCells({}),
      },
      {
        name: "a request past its expiry",
        database: "answers",
        params: leadAt("place", "expired"),
        cells: shopCells({}),
      },
      {
        name: "a reserved request",
        database: "answers",
        params: leadAt("place", "reserved"),
        cells: shopCells({}),
      },
      {
        name: "an open request, at the world's first branch, which no request admits",
        database: "answers",
        params: leadAt("first", "read"),
        cells: leadCells("first", NOT_FOUND_PRO),
      },
      {
        name: "a request its buyer revised since the place's offer, at its branch",
        database: "answers",
        params: leadAt("place", "reconfirm"),
        cells: leadCells("place", ofLead(200)),
      },
      {
        name: "an open request, at seller.stock_unknown's branch",
        database: "answers",
        params: (world) => {
          const { requests } = planted(world);
          return { branch_id: requests.offerShops["seller.stock_unknown"].branch, intent_id: requests.intents.read };
        },
        cells: shopCells({ "seller.stock_unknown": ofLead(200) }),
      },
      {
        name: "a request its buyer revised past the branch's offer, at that branch (ended, FQ69)",
        database: "answers",
        params: (world) => {
          const { requests } = planted(world);
          return {
            branch_id: requests.offerShops["seller.offer_holder_lost_eligibility"].branch,
            intent_id: requests.intents.revised,
          };
        },
        cells: shopCells({ "seller.offer_holder_lost_eligibility": ofLead(200) }),
      },
      {
        name: "a request its buyer revised past every branch, at the requests place's",
        database: "answers",
        params: leadAt("place", "revised"),
        cells: shopCells({}),
      },
      {
        name: "the request naming the catalog seller roles' family, at the requests place's branch",
        database: "answers",
        params: roleRequestAt("place"),
        cells: leadCells("place", ofLead(200)),
      },
      // At each catalog seller role's branch, the same request: NOT_FOUND for its sales clerk too, exactly
      // as a missing request (T7, T65).
      ...CATALOG_SELLERS.map((role): State => ({
        name: `the request naming the catalog seller roles' family, at ${role}'s branch`,
        database: "answers",
        params: roleRequestAt(role),
        cells: shopCells({}),
      })),
      {
        name: "an unknown request",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, intent_id: unknownId("int") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A branch's report of a request (spec §19; T13, T54, T65): through the policy and the predicate
    // first, then the key; the receipt carries ids alone, and the note is for Studio's moderation, in no
    // answer or log line.
    operationId: "reportIntent",
    states: [
      {
        name: "an open request, at the requests place's branch",
        database: "answers",
        params: leadAt("place", "read"),
        request: leadReport("fresh", "place", "read"),
        cells: leadCells("place", ofLead(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: leadAt("place", "read"),
        request: leadReport("replay", "place", "read"),
        cells: leadCells("place", ofLead(201)),
      },
      {
        name: "the same key with another note",
        database: "answers",
        params: leadAt("place", "read"),
        request: leadReport("mismatch", "place", "read"),
        cells: leadCells("place", ofBranch(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: leadAt("place", "read"),
        request: leadReport("keyless", "place", "read"),
        cells: leadCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an open request, as not for the shop",
        database: "answers",
        params: leadAt("place", "read"),
        request: notRelevantReport(false),
        cells: leadCells("place", ofLead(201)),
      },
      {
        name: "an open request, as not for the shop, with a note",
        database: "answers",
        params: leadAt("place", "read"),
        request: notRelevantReport(true),
        cells: leadCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a request its buyer closed",
        database: "answers",
        params: leadAt("place", "closing"),
        request: leadReport("fresh", "place", "closing"),
        cells: shopCells({}),
      },
      {
        name: "an open request, at the world's first branch, which no request admits",
        database: "answers",
        params: leadAt("first", "read"),
        request: leadReport("fresh", "first", "read"),
        cells: leadCells("first", NOT_FOUND_PRO),
      },
      {
        name: "the request naming the catalog seller roles' family, at the requests place's branch",
        database: "answers",
        params: roleRequestAt("place"),
        request: leadReport("fresh", "place", "read"),
        cells: leadCells("place", ofLead(201)),
      },
      ...CATALOG_SELLERS.map((role): State => ({
        name: `the request naming the catalog seller roles' family, at ${role}'s branch`,
        database: "answers",
        params: roleRequestAt(role),
        request: leadReport("fresh", "place", "read"),
        cells: shopCells({}),
      })),
      {
        name: "an unknown request",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, intent_id: unknownId("int") }),
        request: leadReport("fresh", "place", "read"),
        cells: shopCells({}),
      },
      {
        // S05's request Studio removed (slice 8's part 4): no lead any branch reads, as a missing one.
        name: "a request Studio removed, at the requests place's branch",
        database: "answers",
        params: leadAt("place", "removed"),
        request: leadReport("fresh", "place", "removed"),
        cells: shopCells({}),
      },
      {
        // Last: each person's account at its 20 reports in ten minutes, refused before anything is looked
        // up, so as every person alike, and a guessed id exactly as the request (T7).
        name: "past the account's limit of reports",
        database: "answers",
        params: leadAt("place", "read"),
        request: leadReport("fresh", "place", "read", 20),
        cells: byKind(UNAUTHENTICATED, { ...self(429, "RATE_LIMITED"), beforeLookup: true }, UNAUTHENTICATED),
      },
    ],
  },
  {
    // The branch's own offer (M06; spec §5; T7, T8, T10, T71): its sales clerk alone, in its state for the
    // branch now, its photos by id; another branch's, NOT_FOUND exactly as a missing one.
    operationId: "getBranchOffer",
    states: [
      {
        name: "the place's offer, with its photo",
        database: "answers",
        params: branchOfferAt("within"),
        cells: offerCells("place", ofLead(200)),
      },
      {
        // The place's offer on a request Studio removed: ended for its branch (FQ69).
        name: "the place's offer on a request Studio removed",
        database: "answers",
        params: branchOfferAt("removed"),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "the rival's offer above its request's budget",
        database: "answers",
        params: branchOfferAt("above"),
        cells: offerCells("rival", ofLead(200)),
      },
      {
        name: "an offer on a request its buyer revised since",
        database: "answers",
        params: branchOfferAt("reconfirm"),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "an offer past its validity",
        database: "answers",
        params: branchOfferAt("expired"),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "an offer its branch withdrew",
        database: "answers",
        params: branchOfferAt("withdrawn"),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "an offer its buyer declined",
        database: "answers",
        params: branchOfferAt("declined"),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "an offer whose request its buyer revised past the branch's registration (ended, FQ69)",
        database: "answers",
        params: branchOfferAt("ended"),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofLead(200)),
      },
      {
        // When its buyer accepted it; the reservation's own id stays with those who confirm pickups, as its
        // sentinel says (T20).
        name: "the first branch's offer, reserved by the owning buyer",
        database: "answers",
        params: (world) => ({ ...leadAt("first")(world), offer_id: planted(world).requests.reservedOffers.held }),
        cells: leadCells("first", ofLead(200)),
      },
      {
        name: "the place's offer, handed over",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).requests.offerShops.place.branch,
          offer_id: planted(world).requests.soldOffer,
        }),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "the place's offer, at the rival's branch",
        database: "answers",
        params: branchOfferAt("within", "rival"),
        cells: shopCells({}),
      },
      {
        name: "an unknown offer",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, offer_id: unknownId("off") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Espace Pro's Offres (M10; spec §5, §18; T7, T8, T10): the branch's own offers, for its staff who may
    // answer requests (FQ35), never whether a buyer sees one; anyone else NOT_FOUND, as for a missing branch.
    operationId: "listBranchOffers",
    states: [
      {
        name: "the requests place's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.offerShops.place.branch }),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "the place's offers to reconfirm",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.offerShops.place.branch }),
        request: queried({ state: "to_reconfirm" }),
        cells: offerCells("place", ofLead(200)),
      },
      {
        name: "the rival's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.offerShops.rival.branch }),
        cells: offerCells("rival", ofLead(200)),
      },
      ...OFFER_SELLERS.map((role): State => ({
        name: `${role}'s branch`,
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.offerShops[role].branch }),
        cells: offerCells(role, ofLead(200)),
      })),
      {
        name: "the world's first branch, its offers the owning buyer reserved",
        database: "answers",
        params: leadAt("first"),
        cells: leadCells("first", ofLead(200)),
      },
      {
        name: "a cursor that isn't an id",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.offerShops.place.branch }),
        request: queried({ cursor: "not an id" }),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // An offer (B09; spec §5; T7, T8, T14, T27, T71): its request's buyer alone, in its state now, its photos
    // through URLs signed for them; one above the budget, and anyone else's, NOT_FOUND as a missing one.
    operationId: "getOffer",
    states: [
      {
        name: "the place's offer, with its photo",
        database: "answers",
        params: offerAt("within"),
        cells: buyerCells(self(200)),
      },
      {
        // The place's offer on a request Studio removed: suspended for its buyer (FQ69, FQ74).
        name: "the place's offer on a request Studio removed",
        database: "answers",
        params: offerAt("removed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the rival's offer above the budget",
        database: "answers",
        params: offerAt("above"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the rival's offer on the other buyer's request",
        database: "answers",
        params: offerAt("rivals"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "an offer to reconfirm",
        database: "answers",
        params: offerAt("reconfirm"),
        cells: buyerCells(self(200)),
      },
      {
        name: "an offer past its validity",
        database: "answers",
        params: offerAt("expired"),
        cells: buyerCells(self(200)),
      },
      {
        name: "an offer its branch withdrew",
        database: "answers",
        params: offerAt("withdrawn"),
        cells: buyerCells(self(200)),
      },
      {
        name: "an offer the buyer declined",
        database: "answers",
        params: offerAt("declined"),
        cells: buyerCells(self(200)),
      },
      {
        name: "an offer the buyer's revision no longer takes from its branch (withdrawn, FQ69)",
        database: "answers",
        params: offerAt("ended"),
        cells: buyerCells(self(200)),
      },
      {
        name: "an unknown offer",
        database: "answers",
        params: () => ({ offer_id: unknownId("off") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The comparison (B09; spec §5; FQ51, FQ61; T7, T8, T27, T28, T66, T73): a request's offers for its buyer
    // alone, never one above the budget; anyone else NOT_FOUND, as for a missing request.
    operationId: "listIntentMatches",
    states: [
      {
        name: "the owning buyer's request, one offer within its budget and one above",
        database: "answers",
        params: intentAt("read"),
        cells: buyerCells(self(200)),
      },
      {
        name: "by comparable total, the active ones",
        database: "answers",
        params: intentAt("read"),
        request: queried({ sort: "total", state: "active" }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's request",
        database: "answers",
        params: intentAt("other"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "a request revised past an offer's registration (FQ69)",
        database: "answers",
        params: intentAt("revised"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a cursor that isn't an id",
        database: "answers",
        params: intentAt("read"),
        request: queried({ cursor: "not an id" }),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Sending an offer (M06; spec §5; cat §7, §8.1; FQ82; T7, T8, T22, T26, T54, T65): the sales clerk of a
    // branch the predicate admits, from its registration, the stock behind it; anyone else NOT_FOUND before
    // the key is read, as for a missing request or branch.
    operationId: "createOffer",
    states: [
      {
        name: "an open request, from the place's registration, with a photo",
        database: "answers",
        params: intentAt("editing"),
        request: offerRequest("editing", "place"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: intentAt("lapsed"),
        request: offerRequest("lapsed", "place", "replay"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "the same key with another note",
        database: "answers",
        params: intentAt("other"),
        request: offerRequest("other", "place", "mismatch"),
        cells: offerCells("place", ofBranch(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: intentAt("editing"),
        request: offerRequest("editing", "place", "keyless"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a registration that already offered on the request",
        database: "answers",
        params: intentAt("read"),
        request: offerRequest("read", "place"),
        cells: offerCells("place", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the revision before the request's current one",
        database: "answers",
        params: intentAt("reconfirm"),
        request: offerRequest("reconfirm", "rival", "older"),
        cells: offerCells("rival", ofBranch(409, "OFFER_STALE")),
      },
      {
        name: "a registration of unknown availability",
        database: "answers",
        params: intentAt("read"),
        request: offerRequest("read", "seller.stock_unknown"),
        cells: offerCells("seller.stock_unknown", ofBranch(409, "STOCK_CONFLICT")),
      },
      // A request no longer open, to a branch that never offered on it: as a missing one (T7).
      {
        name: "a request its buyer closed, the branch never having offered",
        database: "answers",
        params: intentAt("closed"),
        request: offerRequest("closed", "place"),
        cells: shopCells({}),
      },
      {
        name: "a request past its expiry, the branch never having offered",
        database: "answers",
        params: intentAt("expired"),
        request: offerRequest("expired", "place"),
        cells: shopCells({}),
      },
      // One the branch offered on, that no longer admits it: STATE_CONFLICT, as its ended lead reads (FQ69).
      {
        name: "a request its buyer revised past the registration the branch offered from",
        database: "answers",
        params: intentAt("revised"),
        request: offerRequest("revised", "seller.offer_holder_lost_eligibility"),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofBranch(409, "STATE_CONFLICT")),
      },
      // At each catalog seller role's branch, from its own registration, the request naming their family:
      // NOT_FOUND for its sales clerk too, exactly as a missing request, at the draft and the send (T65).
      ...CATALOG_SELLERS.map((role): State => ({
        name: `the request naming the catalog seller roles' family, from ${role}'s registration`,
        database: "answers",
        params: (world) => ({ intent_id: planted(world).requests.catalog }),
        request: async (context) => {
          const w = planted(context.world);
          const prepared = await offerRequest(
            "read",
            "place",
            "fresh",
            () => w.requests.sellerRegistrations[role],
          )(context);
          return { ...prepared, body: { ...prepared.body, branch_id: w.requests.sellers[role] } };
        },
        cells: shopCells({}),
      })),
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        request: offerRequest("read", "place"),
        cells: shopCells({}),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: intentAt("read"),
        request: async (context) => {
          const prepared = await offerRequest("read", "place")(context);
          return { ...prepared, body: { ...prepared.body, branch_id: unknownId("brn") } };
        },
        cells: shopCells({}),
      },
    ],
  },
  {
    // Revising or reconfirming an offer (M06; spec §5; T26, T27, T54, T65): its branch's sales clerk, with a
    // key and If-Match, while the request's current revision still takes its registration; another branch's
    // offer NOT_FOUND before either is read (T7, T10).
    operationId: "reviseOffer",
    states: [
      {
        name: "an offer on a request its buyer revised, reconfirmed",
        database: "answers",
        params: branchOfferAt("reconfirm"),
        request: offerRevision("reconfirm", "current"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "the rival's offer above the budget, revised",
        database: "answers",
        params: branchOfferAt("above"),
        request: offerRevision("above", "current", { above: true }),
        cells: offerCells("rival", ofLead(201)),
      },
      {
        name: "a version the offer hasn't reached",
        database: "answers",
        params: branchOfferAt("within"),
        request: offerRevision("within", "stale"),
        cells: offerCells("place", ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: branchOfferAt("within"),
        request: offerRevision("within", "unmatched"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: branchOfferAt("within"),
        request: offerRevision("within", "keyless"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an offer its branch withdrew",
        database: "answers",
        params: branchOfferAt("withdrawn"),
        request: offerRevision("withdrawn", "current"),
        cells: offerCells("place", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "an offer whose request no longer takes its registration (FQ69)",
        database: "answers",
        params: branchOfferAt("ended"),
        request: offerRevision("ended", "current"),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the place's offer, at the rival's branch",
        database: "answers",
        params: branchOfferAt("within", "rival"),
        request: offerRevision("within", "current", { at: "rival" }),
        cells: shopCells({}),
      },
      {
        name: "an unknown offer",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, offer_id: unknownId("off") }),
        request: offerRevision("within", "current", { at: "rival" }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Withdrawing an offer (M06; spec §5; T27, T54): its branch's sales clerk, with a key and If-Match, while
    // the offer stands; another branch's NOT_FOUND before either is read (T7, T10).
    operationId: "withdrawOffer",
    states: [
      {
        name: "an offer past its validity",
        database: "answers",
        params: branchOfferAt("expired"),
        request: offerCommand("expired", "current"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "an offer whose request no longer takes its registration (FQ69)",
        database: "answers",
        params: branchOfferAt("ended"),
        request: offerCommand("ended", "current"),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofLead(201)),
      },
      {
        name: "a version the offer hasn't reached",
        database: "answers",
        params: branchOfferAt("within"),
        request: offerCommand("within", "stale"),
        cells: offerCells("place", ofBranch(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: branchOfferAt("within"),
        request: offerCommand("within", "unmatched"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: branchOfferAt("within"),
        request: offerCommand("within", "keyless"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an offer its buyer declined",
        database: "answers",
        params: branchOfferAt("declined"),
        request: offerCommand("declined", "current"),
        cells: offerCells("place", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the rival's offer, at the place's branch",
        database: "answers",
        params: branchOfferAt("rivals", "place"),
        request: offerCommand("rivals", "current"),
        cells: shopCells({}),
      },
      {
        name: "an unknown offer",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.branch, offer_id: unknownId("off") }),
        request: offerCommand("within", "current"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Declining an offer (B09; spec §5; T8, T27, T54): its request's buyer alone, with a key and If-Match;
    // one above the budget, and anyone else's, NOT_FOUND before either is read (T7).
    operationId: "declineOffer",
    states: [
      {
        name: "the rival's offer on the other buyer's request",
        database: "answers",
        params: offerAt("rivals"),
        request: offerCommand("rivals", "current"),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "the rival's offer above the budget",
        database: "answers",
        params: offerAt("above"),
        request: offerCommand("above", "current"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the rival's offer above the budget, without a key",
        database: "answers",
        params: offerAt("above"),
        request: offerCommand("above", "keyless"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "a version the offer hasn't reached",
        database: "answers",
        params: offerAt("within"),
        request: offerCommand("within", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: offerAt("within"),
        request: offerCommand("within", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: offerAt("within"),
        request: offerCommand("within", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "an offer its branch withdrew",
        database: "answers",
        params: offerAt("withdrawn"),
        request: offerCommand("withdrawn", "current"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown offer",
        database: "answers",
        params: () => ({ offer_id: unknownId("off") }),
        request: offerCommand("within", "current"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A request's threads (B09; spec §5; T7, T10): its buyer alone, every branch's that opened one, each in
    // its state now; anyone else NOT_FOUND, as for a missing request.
    operationId: "listIntentThreads",
    states: [
      {
        name: "the owning buyer's request, with the place's and seller.stock_unknown's threads",
        database: "answers",
        params: intentAt("read"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's request, with the rival's thread",
        database: "answers",
        params: intentAt("other"),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "a request its buyer revised past the holder's offer, its thread read-only (FQ69)",
        database: "answers",
        params: intentAt("revised"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a closed request, its thread read-only",
        database: "answers",
        params: intentAt("closed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Opening a thread on a lead (M06; spec §5; T7, T20, T54, T65): staff naming the branch, holding
    // `answer_requests`, through the predicate: the branch's one thread with the buyer, the same on every
    // retry; a lead ended for a branch that offered STATE_CONFLICT; anyone else NOT_FOUND (T7).
    operationId: "openLeadThread",
    states: [
      {
        name: "the place's lead on read, its thread there",
        database: "answers",
        params: intentAt("read"),
        request: leadThreadRequest("read", "place"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "the rival's lead on editing, a new thread",
        database: "answers",
        params: intentAt("editing"),
        request: leadThreadRequest("editing", "rival"),
        cells: offerCells("rival", ofLead(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: intentAt("read"),
        request: leadThreadRequest("read", "place", "replay"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: intentAt("read"),
        request: leadThreadRequest("read", "place", "keyless"),
        cells: offerCells("place", ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the world's first branch, which no request admits",
        database: "answers",
        params: intentAt("read"),
        request: leadThreadRequest("read", "first"),
        cells: shopCells({ "staff.finance": FORBIDDEN_FIRST, "cashier.branch": FORBIDDEN_FIRST }),
      },
      {
        name: "a request its buyer revised past the branch's offer (FQ69)",
        database: "answers",
        params: intentAt("revised"),
        request: leadThreadRequest("revised", "seller.offer_holder_lost_eligibility"),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a request its buyer closed, the branch never having offered",
        database: "answers",
        params: intentAt("closed"),
        request: leadThreadRequest("closed", "place"),
        cells: shopCells({}),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        request: leadThreadRequest("read", "place"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Asking an offer's shop privately (B09; spec §5; T7, T8, T54): the request's buyer alone; an offer
    // above the budget, and anyone else's, NOT_FOUND before the key is read (T7, T8); a request that no
    // longer admits the offer's branch STATE_CONFLICT.
    operationId: "openOfferThread",
    states: [
      {
        name: "the place's offer on read, its thread there",
        database: "answers",
        params: offerAt("within"),
        request: offerThreadRequest(),
        cells: buyerCells(self(201)),
      },
      {
        name: "the rival's offer on the other buyer's request, its thread there",
        database: "answers",
        params: offerAt("rivals"),
        request: offerThreadRequest(),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "the rival's offer above the budget",
        database: "answers",
        params: offerAt("above"),
        request: offerThreadRequest(),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the rival's offer above the budget, without a key",
        database: "answers",
        params: offerAt("above"),
        request: offerThreadRequest("keyless"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: offerAt("within"),
        request: offerThreadRequest("keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "an offer the buyer's revision no longer takes from its branch (FQ69)",
        database: "answers",
        params: offerAt("ended"),
        request: offerThreadRequest(),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown offer",
        database: "answers",
        params: () => ({ offer_id: unknownId("off") }),
        request: offerThreadRequest(),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Reading a thread (B09, M06; spec §5; FQ48; T7, T10): its buyer and its branch's sales clerk alone, the
    // thread in its state now, then its messages, a hidden one's body empty (spec §19); anyone else
    // NOT_FOUND, as for a missing thread.
    operationId: "listThreadMessages",
    states: [
      {
        name: "the place's thread on read, a message hidden",
        database: "answers",
        params: threadAt("place"),
        cells: threadCells("place", self(200), ofLead(200)),
      },
      {
        name: "seller.stock_unknown's thread on the same request",
        database: "answers",
        params: threadAt("unknown"),
        cells: threadCells("unknown", self(200), ofLead(200)),
      },
      {
        name: "the rival's thread on the other buyer's request",
        database: "answers",
        params: threadAt("rivals"),
        cells: threadCells("rivals", self(200), ofLead(200)),
      },
      {
        name: "the holder's thread, read-only since the buyer's revision (FQ69)",
        database: "answers",
        params: threadAt("held"),
        cells: threadCells("held", self(200), ofLead(200)),
      },
      {
        name: "a closed request's thread, with a branch that never offered",
        database: "answers",
        params: threadAt("closed"),
        cells: threadCells("closed", self(200), NOT_FOUND_PRO),
      },
      {
        name: "a page of one",
        database: "answers",
        params: threadAt("place"),
        request: queried({ limit: "1" }),
        cells: threadCells("place", self(200), ofLead(200)),
      },
      {
        name: "a cursor naming none of the thread's messages",
        database: "answers",
        params: threadAt("place"),
        request: queried({ cursor: unknownId("msg") }),
        cells: threadCells("place", self(422, "INVALID_REQUEST"), ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown thread",
        database: "answers",
        params: () => ({ thread_id: unknownId("thr") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Sending in a thread (B09, M06; spec §5; T7, T10, T20, T54): its buyer naming no branch, or its
    // branch's sales clerk naming it; a read-only thread STATE_CONFLICT; the world's first branch's cashier
    // and finance FORBIDDEN where they name it; anyone else NOT_FOUND, as for a missing thread.
    operationId: "sendThreadMessage",
    states: [
      {
        name: "the place's thread on read, as the buyer",
        database: "answers",
        params: threadAt("place"),
        request: messageRequest("place", "buyer", true),
        cells: buyerCells(self(201)),
      },
      {
        name: "the place's thread on read, as the branch",
        database: "answers",
        params: threadAt("place"),
        request: messageRequest("place", "branch", true),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "the rival's thread on the other buyer's request, as the buyer",
        database: "answers",
        params: threadAt("rivals"),
        request: messageRequest("rivals", "buyer", true),
        cells: buyerCells(NOT_FOUND_SELF, self(201)),
      },
      {
        name: "the same key and body again, as the buyer",
        database: "answers",
        params: threadAt("place"),
        request: messageRequest("place", "buyer", true, "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: threadAt("place"),
        request: messageRequest("place", "buyer", false, "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the holder's thread, read-only since the buyer's revision, as the branch (FQ69)",
        database: "answers",
        params: threadAt("held"),
        request: messageRequest("held", "branch", false),
        cells: offerCells("seller.offer_holder_lost_eligibility", ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the holder's read-only thread, as the buyer",
        database: "answers",
        params: threadAt("held"),
        request: messageRequest("held", "buyer", false),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a closed request's thread, as the buyer",
        database: "answers",
        params: threadAt("closed"),
        request: messageRequest("closed", "buyer", false),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "naming the world's first branch",
        database: "answers",
        params: threadAt("place"),
        request: messageRequest("place", "first", false),
        cells: shopCells({ "staff.finance": FORBIDDEN_FIRST, "cashier.branch": FORBIDDEN_FIRST }),
      },
      {
        name: "an unknown thread",
        database: "answers",
        params: () => ({ thread_id: unknownId("thr") }),
        request: messageRequest("place", "buyer", false),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Reporting a thread's message to Studio (spec §19; T7, T13, T54): the thread's other side, the thread
    // open or read-only; one's own side's FORBIDDEN; its note Studio's alone (slice 8); anyone else
    // NOT_FOUND, as for a missing thread.
    operationId: "reportThreadMessage",
    states: [
      {
        name: "the branch's answer on the place's thread, by the buyer",
        database: "answers",
        params: messageAt("place", "answered"),
        request: threadReport("place", "buyer"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the buyer's question on the place's thread, by the branch",
        database: "answers",
        params: messageAt("place", "asked"),
        request: threadReport("place", "branch"),
        cells: offerCells("place", ofLead(201)),
      },
      {
        name: "the buyer's own question, by the buyer",
        database: "answers",
        params: messageAt("place", "asked"),
        request: threadReport("place", "buyer"),
        cells: buyerCells(self(403, "FORBIDDEN")),
      },
      {
        name: "the holder's message on its read-only thread, by the buyer (FQ69)",
        database: "answers",
        params: messageAt("held", "holds"),
        request: threadReport("held", "buyer"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the branch's message Studio hid on the place's thread, by the buyer (slice 8's part 3)",
        database: "answers",
        params: messageAt("place", "hidden"),
        request: threadReport("place", "buyer"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a message of another thread",
        database: "answers",
        params: messageAt("place", "unknowns"),
        request: threadReport("place", "buyer"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "naming the world's first branch",
        database: "answers",
        params: messageAt("place", "asked"),
        request: threadReport("place", "first"),
        cells: shopCells({ "staff.finance": FORBIDDEN_FIRST, "cashier.branch": FORBIDDEN_FIRST }),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: messageAt("place", "answered"),
        request: threadReport("place", "buyer", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown thread",
        database: "answers",
        params: () => ({ thread_id: unknownId("thr"), message_id: unknownId("msg") }),
        request: threadReport("place", "buyer"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A reservation's review (B22; spec §14; FQ47; T7, T8, T27): the checks createReservation makes, its
    // request's buyer alone, nothing held; one above the budget, and anyone else's, NOT_FOUND as a missing one.
    // At a price of the day, anyone signed in to the app, as everyone reads it (T19); at a private answer, the
    // buyer it was given to alone, anyone else NOT_FOUND as for a missing one, its shop included (T11). One that
    // no longer stands, PRICE_STALE with no reason told.
    operationId: "previewReservation",
    states: [
      {
        name: "the place's offer within the budget",
        database: "answers",
        request: reserving("within"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a quantity the offer doesn't state",
        database: "answers",
        request: reserving("within", { overrides: { quantity: 2 } }),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the rival's offer above the budget",
        database: "answers",
        request: reserving("above"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the offer a reservation holds",
        database: "answers",
        request: reserving("reserved:held"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown offer",
        database: "answers",
        request: reserving("unknown"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the price of the day that counts",
        database: "answers",
        request: reservingAt("counted"),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "that price, the shop's internal id named",
        database: "answers",
        request: async (context) =>
          reservingAt("counted", { overrides: { branch_id: planted(context.world).requests.branch } })(context),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "as fresh a price, its branch suspended",
        database: "answers",
        request: reservingAt("suspended"),
        cells: byKind(UNAUTHENTICATED, self(409, "PRICE_STALE"), UNAUTHENTICATED),
      },
      {
        name: "as fresh a price, its merchant not permitted to show one",
        database: "answers",
        request: reservingAt("rivals"),
        cells: byKind(UNAUTHENTICATED, self(409, "PRICE_STALE"), UNAUTHENTICATED),
      },
      {
        name: "an unknown price",
        database: "answers",
        request: reservingAt("unknown price"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "the place's answer to the owning buyer",
        database: "answers",
        request: reservingAt("answer"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the rival's answer to them, its shop no longer permitted",
        database: "answers",
        request: reservingAt("rival's answer"),
        cells: buyerCells(self(409, "PRICE_STALE")),
      },
      {
        name: "an answer to them past its 24 hours",
        database: "answers",
        request: reservingAt("ended answer"),
        cells: buyerCells(self(409, "PRICE_STALE")),
      },
      {
        name: "an unknown answer",
        database: "answers",
        request: reservingAt("unknown answer"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Reserving an offer (B22; spec §4, §14, §28; T7, T8, T13, T22, T27, T54): its request's buyer alone, with
    // a key; one above the budget, and anyone else's, NOT_FOUND before any term is compared. The answer never
    // carries the code. The place's offer on `read` reserved last of those, so no row before reads it reserved. At a
    // price of the day, anyone signed in to the app; at a private answer, the buyer it was given to alone (T11, T19).
    operationId: "createReservation",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: reserving("within", { keyless: true }),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a total other than the offer's",
        database: "answers",
        request: reserving("within", { overrides: { accepted_total_xof: 1 } }),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the rival's offer above the budget",
        database: "answers",
        request: reserving("above"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the offer a reservation holds",
        database: "answers",
        request: reserving("reserved:held"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown offer",
        database: "answers",
        request: reserving("unknown"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the place's offer within the budget, reserved, then the same key and body again",
        database: "answers",
        request: reserving("within", { replay: true }),
        cells: buyerCells(self(201)),
      },
      {
        name: "at the price of the day that counts, no Idempotency-Key",
        database: "answers",
        request: reservingAt("counted", { keyless: true }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "as fresh a price, its branch suspended",
        database: "answers",
        request: reservingAt("suspended"),
        cells: byKind(UNAUTHENTICATED, self(409, "PRICE_STALE"), UNAUTHENTICATED),
      },
      {
        name: "the rival's answer to the owning buyer, its shop no longer permitted",
        database: "answers",
        request: reservingAt("rival's answer"),
        cells: buyerCells(self(409, "PRICE_STALE")),
      },
      {
        name: "an unknown answer",
        database: "answers",
        request: reservingAt("unknown answer"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "at the price that counts, by each person, then the same key and body again",
        database: "answers",
        request: reservingAt("counted", { replay: isPerson }),
        cells: byKind(UNAUTHENTICATED, self(201), UNAUTHENTICATED),
      },
      {
        name: "at the place's answer to the owning buyer, then the same key and body again",
        database: "answers",
        request: reservingAt("answer", { replay: (role) => role === "buyer.owner" }),
        cells: buyerCells(self(201)),
      },
      {
        name: "at the same price again, one held there already",
        database: "answers",
        request: reservingAt("counted"),
        cells: byKind(UNAUTHENTICATED, self(409, "STATE_CONFLICT"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A reservation (B22; spec §14; T1, T7, T13): its buyer alone, in its state now, never its code; anyone
    // else NOT_FOUND, as for a missing one.
    operationId: "getReservation",
    states: [
      {
        name: "the held reservation, its branch suspended since (FQ46)",
        database: "answers",
        params: reservationAt("held"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a reservation past its deadline, read expired",
        database: "answers",
        params: reservationAt("lapsed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the one made at a price of the day that has expired since",
        database: "answers",
        params: (world) => ({ reservation_id: planted(world).priced.price.reservation }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's, made at a shop's answer to them alone (T11)",
        database: "answers",
        params: (world) => ({ reservation_id: planted(world).priced.answer.reservation }),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "the one a plan made for its buyer, with their payment",
        database: "answers",
        params: (world) => ({ reservation_id: planted(world).campaigns.collected.reservation }),
        cells: buyerCells(self(200)),
      },
      {
        name: "an unknown reservation",
        database: "answers",
        params: () => ({ reservation_id: unknownId("rsv") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The buyer's reservations (B22; spec §14; T1, T13): each account's own, never another's, never a code.
    operationId: "listMyReservations",
    states: [
      {
        name: "the caller's own",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A branch's reservations (M12; spec §14; FQ45, FQ48; T7, T8, T13, T20): its staff who confirm pickups,
    // each by its purchase's reference, never the code, the buyer, the request or its budget.
    operationId: "listBranchReservations",
    states: [
      {
        name: "the world's first branch, a reservation held and one past its deadline",
        database: "answers",
        params: leadAt("first"),
        cells: pickupCells(ofBranch(200)),
      },
      {
        name: "the branch whose plan made one: what was paid online, never the payment nor who paid",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).campaigns.collected.branch }),
        cells: collectingCells(ofBranch(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        params: leadAt("first"),
        request: queried({ cursor: "not an id" }),
        cells: pickupCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the requests place's branch, where no role confirms pickups",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // The pickup code (B23; spec §14; T13): its reservation's buyer alone, while it reads reserved; anyone
    // else NOT_FOUND, as for a missing reservation.
    operationId: "getPickupCode",
    states: [
      {
        name: "the held reservation",
        database: "answers",
        params: reservationAt("held"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the reservation made at a price of the day",
        database: "answers",
        params: (world) => ({ reservation_id: planted(world).priced.price.reservation }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the one a plan made for its buyer",
        database: "answers",
        params: (world) => ({ reservation_id: planted(world).campaigns.collected.reservation }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the other buyer's, made at a shop's answer to them alone (T11)",
        database: "answers",
        params: (world) => ({ reservation_id: planted(world).priced.answer.reservation }),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "a reservation past its deadline",
        database: "answers",
        params: reservationAt("lapsed"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown reservation",
        database: "answers",
        params: () => ({ reservation_id: unknownId("rsv") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // A new pickup code (B23; spec §14; T13, T54): its reservation's buyer alone, with a key, the answer
    // never the code; anyone else NOT_FOUND, as for a missing reservation. The limit is the route tests'.
    operationId: "reissuePickupCode",
    states: [
      {
        name: "the held reservation",
        database: "answers",
        params: reservationAt("held"),
        request: reissuing("fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: reservationAt("held"),
        request: reissuing("replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: reservationAt("held"),
        request: reissuing("keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a reservation past its deadline",
        database: "answers",
        params: reservationAt("lapsed"),
        request: reissuing("fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown reservation",
        database: "answers",
        params: () => ({ reservation_id: unknownId("rsv") }),
        request: reissuing("fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Cancelling a reservation (B22; spec §4, §14; T54): its buyer alone, with a key and If-Match; anyone else
    // NOT_FOUND before either is read (T7). Last of all: the held reservation cancelled.
    operationId: "cancelReservation",
    states: [
      {
        name: "no If-Match",
        database: "answers",
        params: reservationAt("held"),
        request: cancelling("held", "unmatched"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: reservationAt("held"),
        request: cancelling("held", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a version the reservation hasn't reached",
        database: "answers",
        params: reservationAt("held"),
        request: cancelling("held", "stale"),
        cells: buyerCells(self(409, "VERSION_CONFLICT")),
      },
      {
        name: "a reservation past its deadline",
        database: "answers",
        params: reservationAt("lapsed"),
        request: cancelling("lapsed", "current"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the held reservation",
        database: "answers",
        params: reservationAt("held"),
        request: cancelling("held", "current"),
        cells: buyerCells(self(201)),
      },
      {
        name: "an unknown reservation",
        database: "answers",
        params: () => ({ reservation_id: unknownId("rsv") }),
        request: cancelling("held", "current"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // Confirming the handover (M17; spec §14, §28; T7, T13, T20, T25, T54; A10): its branch's staff who confirm
    // pickups, the branch named in the body, its policy asked first (FORBIDDEN before the purchase is looked
    // up); a purchase not at that branch NOT_FOUND, at the same merchant too, a purchase at its limit of
    // attempts too (RATE_LIMITED to its branch's alone). Last: the handed purchase handed over by the first
    // branch's cashier, its replay answered as recorded, then the owner's attempt refused, as it's collected;
    // the purchases' reads after it read its receipt, with the shop's number, never the code (T13).
    operationId: "redeemPurchase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: purchaseAt("handed"),
        request: redeeming("handed", "keyless"),
        cells: handoverCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a code that isn't the buyer's",
        database: "answers",
        params: purchaseAt("handed"),
        request: redeeming("handed", "wrong"),
        cells: handoverCells(ofBranch(422, "PICKUP_CODE_REFUSED")),
      },
      {
        name: "a purchase past its deadline",
        database: "answers",
        params: purchaseAt("lapsed"),
        request: redeeming("lapsed", "code"),
        cells: handoverCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the merchant's second branch named, where the purchase isn't",
        database: "answers",
        params: purchaseAt("handed"),
        request: redeeming("handed", "code", "second"),
        cells: shopCells({}),
      },
      {
        name: "a purchase at its limit of attempts",
        database: "answers",
        params: purchaseAt("counter"),
        request: redeeming("counter", "limited"),
        cells: handoverCells(ofBranch(429, "RATE_LIMITED")),
      },
      {
        name: "a purchase at its limit of attempts, the merchant's second branch named",
        database: "answers",
        params: purchaseAt("counter"),
        request: redeeming("counter", "limited", "second"),
        cells: shopCells({}),
      },
      {
        name: "an unknown purchase",
        database: "answers",
        params: () => ({ purchase_id: unknownId("pur") }),
        request: redeeming("handed", "code"),
        cells: handoverCells(NOT_FOUND_PRO),
      },
      {
        name: "the buyer's code: the cashier's handover sent again with its key and body, then the owner's",
        database: "answers",
        params: purchaseAt("handed"),
        request: redeeming("handed", "replay"),
        cells: { ...handoverCells(ofBranch(201)), "staff.owner": ofBranch(409, "STATE_CONFLICT") },
      },
    ],
  },
  {
    // A review of a purchase handed over (B24; spec §14, §20; FQ44; T7, T13, T54): its buyer's alone, once,
    // after the handover; anyone else NOT_FOUND, as for a missing purchase, before the key is asked for. Last:
    // the handed purchase, handed over by redeemPurchase's last row, reviewed by its buyer's step, the cell's
    // the replay, then another key STATE_CONFLICT; the purchase's reads after it read the review (T13).
    operationId: "createReview",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: purchaseAt("handed"),
        request: reviewing("handed", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a phone number in the text",
        database: "answers",
        params: purchaseAt("handed"),
        request: reviewing("handed", "phone"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the counter purchase, not handed over",
        database: "answers",
        params: purchaseAt("counter"),
        request: reviewing("counter", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a purchase past its deadline",
        database: "answers",
        params: purchaseAt("lapsed"),
        request: reviewing("lapsed", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown purchase",
        database: "answers",
        params: () => ({ purchase_id: unknownId("pur") }),
        request: reviewing("handed", "fresh"),
        cells: buyerCells(NOT_FOUND_SELF),
      },
      {
        name: "the handed purchase: its buyer's review sent again with its key and body",
        database: "answers",
        params: purchaseAt("handed"),
        request: reviewing("handed", "replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the handed purchase reviewed, another key",
        database: "answers",
        params: purchaseAt("handed"),
        request: reviewing("handed", "fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
    ],
  },
  {
    // The branch's response to a review (spec §20; FQ70; T7, T13, T20, T54): its owner or a manager there; its
    // other staff FORBIDDEN, by the policy on the branch before the review is looked up; another branch's
    // review NOT_FOUND, at the same merchant too. Last: the handed purchase's review, answered once by the
    // manager, whose cell plays first (`ROLES`), the owner's then STATE_CONFLICT.
    operationId: "respondToReview",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: reviewAt(),
        request: responding("keyless"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a phone number in the text",
        database: "answers",
        params: reviewAt(),
        request: responding("phone"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown review at the world's first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, review_id: unknownId("rev") }),
        request: responding("fresh"),
        cells: managerCells(NOT_FOUND_PRO),
      },
      {
        name: "the review at the merchant's second branch, where it isn't",
        database: "answers",
        params: reviewAt("second"),
        request: responding("fresh"),
        cells: shopCells({ "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the handed purchase's review: the manager's response, then the owner's",
        database: "answers",
        params: reviewAt(),
        request: responding("fresh"),
        cells: { ...managerCells(ofBranch(201)), "staff.owner": ofBranch(409, "STATE_CONFLICT") },
      },
    ],
  },
  {
    // A branch's report of a review to Studio (spec §20; FQ70; T7, T20, T54): its owner or a manager there, as
    // its response; reporting again answers the branch's report Studio hasn't decided, so the owner's cell, after
    // the manager's, answers the manager's report.
    operationId: "reportReview",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: reviewAt(),
        request: reporting("keyless"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown review at the world's first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, review_id: unknownId("rev") }),
        request: reporting("fresh"),
        cells: managerCells(NOT_FOUND_PRO),
      },
      {
        name: "the review at the merchant's second branch, where it isn't",
        database: "answers",
        params: reviewAt("second"),
        request: reporting("fresh"),
        cells: shopCells({ "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the handed purchase's review: the manager's report, then the owner's",
        database: "answers",
        params: reviewAt(),
        request: reporting("fresh"),
        cells: managerCells(ofBranch(201)),
      },
    ],
  },
  {
    // A purchase (B23, B24; spec §14; T1, T7, T13): its buyer alone, in its state now, never who handed it
    // over nor its code; anyone else NOT_FOUND, as for a missing one.
    operationId: "getPurchase",
    states: [
      {
        name: "the counter purchase, ready, its branch suspended since (FQ46)",
        database: "answers",
        params: purchaseAt("counter"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the handed purchase, collected, with its receipt, its review and the branch's response",
        database: "answers",
        params: purchaseAt("handed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the purchase of a reservation its buyer cancelled",
        database: "answers",
        params: purchaseAt("held"),
        cells: buyerCells(self(200)),
      },
      {
        name: "a purchase past its deadline, read cancelled",
        database: "answers",
        params: purchaseAt("lapsed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the purchase of a reservation made at a price of the day",
        database: "answers",
        params: (world) => ({ purchase_id: planted(world).priced.price.purchase }),
        cells: buyerCells(self(200)),
      },
      {
        name: "the purchase of the other buyer's, made at a shop's answer to them alone (T11)",
        database: "answers",
        params: (world) => ({ purchase_id: planted(world).priced.answer.purchase }),
        cells: buyerCells(NOT_FOUND_SELF, self(200)),
      },
      {
        name: "the one a plan made for its buyer, with their payment",
        database: "answers",
        params: (world) => ({ purchase_id: planted(world).campaigns.collected.purchase }),
        cells: buyerCells(self(200)),
      },
      {
        name: "an unknown purchase",
        database: "answers",
        params: () => ({ purchase_id: unknownId("pur") }),
        cells: buyerCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // The buyer's purchases (B24, Mes achats; spec §14; T1, T13): each account's own, never another's.
    operationId: "listMyPurchases",
    states: [
      {
        name: "the caller's own",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "the ready ones",
        database: "answers",
        request: queried({ state: "ready" }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A purchase at the counter (M17; spec §14; FQ48; T7, T8, T13, T20): its branch's staff who confirm
    // pickups, by its reference, never the code, the buyer, the request or its budget; another branch's
    // NOT_FOUND, at the same merchant too.
    operationId: "getBranchPurchase",
    states: [
      {
        name: "the counter purchase at the world's first branch",
        database: "answers",
        params: counterAt("counter"),
        cells: purchaseCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        name: "the purchase made at the world's first branch's price of the day",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.branch,
          purchase_id: planted(world).priced.price.purchase,
        }),
        cells: purchaseCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        name: "the purchase made at that branch's own answer to one buyer: what's due, never whose, nor their question",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.branch,
          purchase_id: planted(world).priced.answer.purchase,
        }),
        cells: purchaseCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        name: "the handed purchase, collected, with its receipt and who confirmed it",
        database: "answers",
        params: counterAt("handed"),
        cells: purchaseCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        name: "the purchase of a reservation its buyer cancelled",
        database: "answers",
        params: counterAt("held"),
        cells: purchaseCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        name: "the counter purchase at the merchant's second branch, where it isn't",
        database: "answers",
        params: counterAt("counter", "second"),
        cells: shopCells({}),
      },
      {
        name: "one its plan made: what was paid online, never the payment nor who paid",
        database: "answers",
        params: collectedAt,
        cells: collectingCells(ofBranch(200)),
      },
      {
        name: "the counter purchase at the requests place's branch, where no role confirms pickups",
        database: "answers",
        params: counterAt("counter", "place"),
        cells: shopCells({ "seller.eligible_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown purchase at the world's first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, purchase_id: unknownId("pur") }),
        cells: purchaseCells(NOT_FOUND_PRO, NOT_FOUND_PRO),
      },
    ],
  },
  {
    // A branch's purchases (M16; spec §14; FQ48; T1, T7, T8, T13, T20): its staff who confirm pickups, by
    // M16's filters or the reference a buyer shows, never the code, the buyer, the request or its budget.
    operationId: "listBranchPurchases",
    states: [
      {
        name: "the world's first branch: one ready, one collected, one cancelled by its buyer, one past its deadline",
        database: "answers",
        params: leadAt("first"),
        cells: purchaseCells(ofBranch(200)),
      },
      {
        name: "the ready ones",
        database: "answers",
        params: leadAt("first"),
        request: queried({ view: "ready" }),
        cells: purchaseCells(ofBranch(200)),
      },
      {
        name: "the collected ones",
        database: "answers",
        params: leadAt("first"),
        request: queried({ view: "collected" }),
        cells: purchaseCells(ofBranch(200)),
      },
      {
        name: "the counter purchase's reference",
        database: "answers",
        params: leadAt("first"),
        request: ({ world }) =>
          Promise.resolve({ query: { reference: planted(world).requests.purchases.counter.reference } }),
        cells: purchaseCells(ofBranch(200)),
      },
      {
        name: "those one plan made, at the branch that published it",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).campaigns.collected.branch }),
        request: ({ world }) => Promise.resolve({ query: { campaign_id: planted(world).campaigns.collected.plan } }),
        cells: collectingCells(ofBranch(200)),
      },
      {
        name: "another shop's plan, asked for at the first branch: nothing",
        database: "answers",
        params: leadAt("first"),
        request: ({ world }) => Promise.resolve({ query: { campaign_id: planted(world).campaigns.collected.plan } }),
        cells: purchaseCells(ofBranch(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        params: leadAt("first"),
        request: queried({ cursor: "not an id" }),
        cells: purchaseCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the requests place's branch, where no role confirms pickups",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A branch's reviews (spec §20; FQ44, FQ70; T7, T8, T13, T20): its owner or a manager there, every review
    // with its response and whether its report waits; never the buyer, the purchase or a day.
    operationId: "listBranchReviews",
    states: [
      {
        name: "the world's first branch: the handed purchase's review, answered and reported",
        database: "answers",
        params: leadAt("first"),
        cells: managerCells(ofBranch(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        params: leadAt("first"),
        request: queried({ cursor: "not an id" }),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the merchant's second branch, no review",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Espace Pro's Accueil (M04; spec §18; FQ35; T7, T8, T20): any of the branch's staff, each count only for a
    // capability held there; counts only, naming nothing they count.
    operationId: "getBranchDashboard",
    states: [
      {
        name: "the world's first branch",
        database: "answers",
        params: leadAt("first"),
        cells: stockReaders(FIRST_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the merchant's second branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: stockReaders(SECOND_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: stockReaders(SUSPENDED_BRANCH_STAFF, ofBranch(200)),
      },
      {
        name: "the requests place's branch",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // Public (B10, B04; spec §6; cat §9.1; T2, T4, T9, T11, T19): the packs followed with the price that counts
    // in the zones asked, for anyone alike: the requests place's, planted for everyone in these reads. The
    // expired ones, at the first branch, the competitor's and the requests place's own, read nowhere here, nor do
    // the fresh ones hidden: at the place's merchant's suspended branch, and at the rival's, not permitted.
    operationId: "listDailyProducts",
    states: [
      {
        name: "the requests place's zone, where one of its two prices counts",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: planted(world).requests.zone } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "the first branch's and the competitor's zone, each price expired, and one that isn't there",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: [world.ids.zone, unknownId("zon")] } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "both zones, a page of one",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { zone_id: [world.ids.zone, planted(world).requests.zone], limit: "1" } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "words of the world's catalog",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { zone_id: planted(world).requests.zone, q: planted(world).catalog.word } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a cursor that names a draft",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            query: { zone_id: planted(world).requests.zone, cursor: `0:${planted(world).entries.draft}:1` },
          }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
      {
        name: "a cursor that names a variant never published",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            query: { zone_id: planted(world).requests.zone, cursor: `0:${planted(world).entries.unpublished}:1` },
          }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
      {
        name: "a cursor that names a published variant's draft version",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            query: { zone_id: planted(world).requests.zone, cursor: `0:${planted(world).entries.material}:2` },
          }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
      {
        name: "no zone",
        database: "answers",
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Public (B11; spec §6; T2, T4, T9, T11, T19, T64): one pack's prices that count, for anyone alike, each with
    // its shop by its page's id, name and zone, never the branch's own id. A pack never published is missing.
    operationId: "compareDailyPrices",
    states: [
      {
        name: "the pack whose price at the requests place counts",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).dailyPacks.counted }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: [planted(world).requests.zone, world.ids.zone] } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "the pack whose every price expired but one, hidden",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).dailyPacks.shown }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: [planted(world).requests.zone, world.ids.zone] } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a pack merged into another, so compared no longer",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).catalog.merged }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a published variant with a draft version, not followed",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).entries.material }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a variant never published",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).entries.unpublished }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone } }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "a family never published",
        database: "answers",
        params: (world) => ({ variant_id: planted(world).entries.draft }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone } }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "a pack that isn't there",
        database: "answers",
        params: () => ({ variant_id: unknownId("var") }),
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone } }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Public (B05; ADR-094; T2, T4, T8, T9, T11, T19): what the shops of the zones named list for a search, for anyone
    // alike: the same price as above, with its shop by its page's id, name and zone, never the branch's own id. What the
    // buyer would pay is in no answer, and a price above it is counted, its shop never named. An entry never published,
    // one of the catalog's nobody lists and one that isn't there answer 200, the first and the last alike.
    operationId: "searchListedProducts",
    states: [
      {
        name: "words of the world's catalog, at the requests place, whatever the price",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ body: listedSearch(world, { type: "words", words: planted(world).catalog.word }) }),
        cells: everyRole(everyone(200)),
      },
      {
        // What this buyer would pay is told to nobody, themself included (T8).
        name: "the pack whose price there counts, for a price of the buyer's own",
        database: "answers",
        request: ({ world }) => {
          const theirs = amountSentinel("what a buyer would pay for a listed product", []);
          const what = { type: "entry", entry_id: planted(world).dailyPacks.counted };
          return Promise.resolve({
            body: listedSearch(world, what, { max_total_xof: theirs.amount }),
            sentinels: [theirs],
          });
        },
        cells: everyRole(everyone(200)),
      },
      {
        name: "the same pack, whatever its price",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: listedSearch(world, { type: "entry", entry_id: planted(world).dailyPacks.counted }),
          }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "the same pack, for less than its price",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: listedSearch(
              world,
              { type: "entry", entry_id: planted(world).dailyPacks.counted },
              { max_total_xof: 1 },
            ),
          }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "the pack whose every price expired but one, hidden",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ body: listedSearch(world, { type: "entry", entry_id: planted(world).dailyPacks.shown }) }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a variant merged into another",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ body: listedSearch(world, { type: "entry", entry_id: planted(world).catalog.merged }) }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a family never published",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ body: listedSearch(world, { type: "entry", entry_id: planted(world).entries.draft }) }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "an entry that isn't there",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ body: listedSearch(world, { type: "entry", entry_id: unknownId("var") }) }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a requirement that isn't its category's",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            body: listedSearch(world, {
              type: "entry",
              entry_id: planted(world).dailyPacks.counted,
              requirements: [
                { type: "boolean", key: "not_a_key", value: true, importance: "required", source: "explicit" },
              ],
            }),
          }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
      {
        name: "no zone",
        database: "answers",
        request: () => Promise.resolve({ body: { what: { type: "words", words: "riz" }, quantity: 1 } }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Public (B09, B11; ADR-092; T7, T8, T9, T14, T27): the address of a recording at the press, for whoever an answer
    // gives those details now, and for nobody else, their shop's staff included once Studio took them off.
    operationId: "getShopRecording",
    states: [
      {
        name: "beside the price that counts",
        database: "answers",
        params: detailsAt("counted"),
        cells: everyRole(everyone(200)),
      },
      {
        name: "sent with an offer, off the product since: its buyer's and its shop's",
        database: "answers",
        params: detailsAt("offered"),
        cells: {
          ...everyRole(everyone(404, "NOT_FOUND")),
          "buyer.owner": everyone(200),
          "seller.eligible_branch": everyone(200),
        },
      },
      {
        name: "on a product without a price that counts: its branch's staff's",
        database: "answers",
        params: detailsAt("own"),
        cells: {
          ...everyRole(everyone(404, "NOT_FOUND")),
          ...Object.fromEntries(FIRST_BRANCH_STAFF.map((role) => [role, everyone(200)])),
        },
      },
      {
        name: "what a shop says of itself on its page",
        database: "answers",
        params: detailsAt("page"),
        cells: everyRole(everyone(200)),
      },
      {
        name: "what a branch says of itself, its page not published: its staff's",
        database: "answers",
        params: detailsAt("unpublished"),
        cells: {
          ...everyRole(everyone(404, "NOT_FOUND")),
          ...Object.fromEntries(FIRST_BRANCH_STAFF.map((role) => [role, everyone(200)])),
        },
      },
      {
        name: "what a suspended branch says of itself",
        database: "answers",
        params: detailsAt("closed"),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "taken off by Studio",
        database: "answers",
        params: detailsAt("hidden"),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "details that aren't there",
        database: "answers",
        params: () => ({ details_id: unknownId("pdt") }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Reporting what a shop says (B09, B11; ADR-092; spec §19; T7, T13, T54): anyone signed in to the app, but its shop's
    // staff at any branch, refused as theirs; ones Studio took off are missing to everyone.
    operationId: "reportShopDetails",
    states: [
      {
        name: "beside the price that counts",
        database: "answers",
        params: detailsAt("counted"),
        request: detailsReport("fresh", "counted"),
        cells: reporterCells(self(201), ["seller.eligible_branch"]),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: detailsAt("counted"),
        request: detailsReport("replay", "counted"),
        cells: reporterCells(self(201), ["seller.eligible_branch"]),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: detailsAt("counted"),
        request: detailsReport("keyless", "counted"),
        cells: reporterCells(self(422, "INVALID_REQUEST"), ["seller.eligible_branch"]),
      },
      {
        name: "on the first branch's product",
        database: "answers",
        params: detailsAt("own"),
        request: detailsReport("fresh", "own"),
        cells: reporterCells(self(201), [...FIRST_BRANCH_STAFF, "cashier.other_branch", "staff.suspended_branch"]),
      },
      {
        name: "what a shop says of itself on its page",
        database: "answers",
        params: detailsAt("page"),
        request: detailsReport("fresh", "page"),
        cells: reporterCells(self(201), ["seller.eligible_branch"]),
      },
      {
        name: "what a suspended branch says of itself, heard before: its page still opens",
        database: "answers",
        params: detailsAt("closed"),
        request: detailsReport("fresh", "closed"),
        cells: reporterCells(self(201), ["seller.eligible_branch"]),
      },
      {
        name: "what a branch says of itself, its page not published: missing, but to its staff",
        database: "answers",
        params: detailsAt("unpublished"),
        request: detailsReport("fresh", "unpublished"),
        cells: reporterCells(self(404, "NOT_FOUND"), FIRST_BRANCH_STAFF),
      },
      {
        name: "taken off by Studio",
        database: "answers",
        params: detailsAt("hidden"),
        request: detailsReport("fresh", "hidden"),
        cells: reporterCells(self(404, "NOT_FOUND"), []),
      },
      {
        name: "details that aren't there",
        database: "answers",
        params: () => ({ details_id: unknownId("pdt") }),
        request: detailsReport("fresh", "counted"),
        cells: reporterCells(self(404, "NOT_FOUND"), []),
      },
      {
        // Last: each account at its 20 reports in ten minutes, refused before anything is looked up (T7).
        name: "past the account's limit of reports",
        database: "answers",
        params: detailsAt("counted"),
        request: detailsReport("fresh", "counted", 20),
        cells: byKind(UNAUTHENTICATED, { ...self(429, "RATE_LIMITED"), beforeLookup: true }, UNAUTHENTICATED),
      },
    ],
  },
  {
    // Public (W03, B31; spec §18; T16): the same PublicStorefront as the preview, for anyone alike, once its
    // merchant is published; missing to everyone until then, its own staff included, as an id nobody holds
    // (T7). Its photos are their public copies (ADR-056): the world's planted copy of the place's photo
    // reads here, everyone's; the copy of its photo taken off, and the unpublished first branch's photo's,
    // nobody's (the sentinels' keys). Its prices are those that count now (FQ51): the requests place's current
    // one, planted for everyone, and not its expired one, which is its staff's alone.
    operationId: "getPublicStorefront",
    states: [
      {
        name: "the requests place's branch, its merchant approved",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.publicId }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "the branch of the owner's shop that's paid, with its plans that run (B31)",
        database: "answers",
        params: (world) => ({ public_id: planted(world).shops.paidPublicId }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "the first branch, its merchant asked for information",
        database: "answers",
        params: (world) => ({ public_id: planted(world).shops.publicIds.branch }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "the requests place's merchant's suspended branch: published, closed (FQ42)",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.closedPublicId }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "the first branch's merchant's suspended branch, its merchant asked for information",
        database: "answers",
        params: (world) => ({ public_id: planted(world).shops.publicIds.suspendedBranch }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "the competitor's branch, its dossier a draft",
        database: "answers",
        params: (world) => ({ public_id: planted(world).shops.publicIds.competitor }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "an unknown storefront",
        database: "answers",
        params: () => ({ public_id: unknownId("bq") }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Les boutiques (ADR-099; T7, T9, T16, T17, T73): the zones' shops whose page guests can open and that take buyers, for
    // anyone alike, each by its page's id, name, zone, categories and first photo. Never an unpublished or suspended one,
    // the business's name, a branch's own id, or how many follow it.
    operationId: "listStorefronts",
    states: [
      {
        name: "the requests place's zone, with its shops, its suspended branch and one that isn't there",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { zone_id: [planted(world).requests.zone, unknownId("zon")] } }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "the world's zone, whose shops are approved, sent, asked for more or not sent yet",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone, limit: "100" } }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone, cursor: "bq_a" } }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Mon audience (ADR-099; T6, T9, T20): four totals, the owner's and a manager's of that branch alone. Before the visits'
    // rows, which add to the totals planted.
    operationId: "getShopAudience",
    states: [
      {
        name: "the first branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch }),
        cells: managerCells(ofBranch(200)),
      },
      {
        name: "the second branch, where the manager doesn't work",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "a branch in a zone Studio archived",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.archivedBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200) }),
      },
      {
        name: "the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "staff.suspended_branch": ofBranch(200) }),
      },
      {
        name: "the requests place, one of the shops its buyers follow",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // One more opening of a shop's page (ADR-099; T7, T16): anyone's, answered the same whoever they are, the shop's own
    // staff included, and as for a missing shop when its page isn't published.
    operationId: "recordStorefrontVisit",
    states: [
      {
        name: "the requests place's page",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.publicId }),
        request: () => Promise.resolve({ body: { opened: "page" } }),
        cells: everyRole(everyone(204)),
      },
      {
        name: "a product, at its suspended branch: published, closed (FQ42)",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.closedPublicId }),
        request: () => Promise.resolve({ body: { opened: "product" } }),
        cells: everyRole(everyone(204)),
      },
      {
        name: "the first branch's page, its merchant asked for information",
        database: "answers",
        params: (world) => ({ public_id: planted(world).shops.publicIds.branch }),
        request: () => Promise.resolve({ body: { opened: "page" } }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "an unknown page",
        database: "answers",
        params: () => ({ public_id: unknownId("bq") }),
        request: () => Promise.resolve({ body: { opened: "page" } }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Public (spec §20; FQ44): the branch's reviews Studio hasn't hidden, with its response, never the buyer,
    // the purchase, its price or a day; the first branch's review, written by the rows above, stays missing
    // with its unpublished storefront (T7).
    operationId: "listStorefrontReviews",
    states: [
      {
        name: "the requests place's branch: a review answered, another hidden by Studio",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.publicId }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "the requests place's branch, after its hidden review",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.publicId }),
        request: ({ world }) =>
          Promise.resolve({ query: { cursor: planted(world).requests.storefront.reviews.hidden } }),
        cells: everyRole(ofStorefront(200)),
      },
      {
        name: "the requests place's branch, after a review of another branch's",
        database: "answers",
        params: (world) => ({ public_id: planted(world).requests.storefront.publicId }),
        request: () => {
          if (MADE.review === undefined) throw new Error("privacy: createReview's row made no review before this row");
          return Promise.resolve({ query: { cursor: MADE.review } });
        },
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
      {
        name: "the first branch, reviewed by the rows above, its merchant asked for information",
        database: "answers",
        params: (world) => ({ public_id: planted(world).shops.publicIds.branch }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "an unknown storefront",
        database: "answers",
        params: () => ({ public_id: unknownId("bq") }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Opening a case (B30; spec §14, §17; T7, T13, T14, T54): a buyer's own, about their account or a
    // reservation, purchase or request of theirs; a subject or a photo not theirs NOT_FOUND, before the kind is
    // compared. Last: the owning buyer's pickup problem at the `counter` reservation, holding it, its replay
    // answered as recorded, then another key STATE_CONFLICT, as the reservation has its case; the case rows
    // after read it (`MADE`), with the reservation's branch, reference and amounts for Studio (S04).
    operationId: "createSupportCase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: caseRequest("keyless"),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "a deletion request naming the owning buyer's reservation",
        database: "answers",
        request: caseRequest("misfit"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a pickup problem with the owning buyer's photo not yet checked",
        database: "answers",
        request: caseRequest("pending"),
        cells: buyerCells(self(409, "MEDIA_NOT_READY")),
      },
      {
        name: "an account case with a photo attached to another case",
        database: "answers",
        request: caseRequest("attached"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "a pickup problem at a reservation collected",
        database: "answers",
        request: caseRequest("handed"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a pickup problem at an unknown reservation",
        database: "answers",
        request: caseRequest("unknown"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "an account case with an upload nobody has",
        database: "answers",
        request: caseRequest("nowhere"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "a pickup problem at the counter reservation, opened, then the same key and body again",
        database: "answers",
        request: caseRequest("replay"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a pickup problem at the counter reservation again, with another key",
        database: "answers",
        request: caseRequest("again"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a payment nobody made",
        database: "answers",
        request: paymentReport("unknown"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "the owning buyer's payment that has its case",
        database: "answers",
        request: paymentReport("paid"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the owning buyer's payment that waits",
        database: "answers",
        request: paymentReport("waiting"),
        cells: buyerCells(self(201)),
      },
    ],
  },
  {
    // The branch's cases (M19; T7, T9, T20): its owner's all, its manager's those about a sale, finance's those about a
    // payout; its counter's FORBIDDEN, and the branch missing to anyone else. Never a customer's words, photos or name.
    operationId: "listBranchCases",
    states: [
      {
        name: "the first branch's",
        database: "answers",
        params: branchCasesAt("first"),
        cells: branchCaseCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "the shop's that's paid",
        database: "answers",
        params: branchCasesAt("paid"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "those resolved, one at a time",
        database: "answers",
        params: branchCasesAt("first"),
        request: queried({ state: "resolved", limit: "1" }),
        cells: branchCaseCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        params: branchCasesAt("first"),
        request: queried({ cursor: "not a place" }),
        cells: branchCaseCells(ofBranch(422, "INVALID_REQUEST"), ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the merchant's second branch's",
        database: "answers",
        params: branchCasesAt("second"),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      { name: "an unknown branch's", database: "answers", params: branchCasesAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // One of them (M19; T7, T9, T14): its shop's own words and photos, and what Mon Bro wrote to it.
    operationId: "getBranchCase",
    states: [
      ...(
        [
          ...(["dispute", "sale", "decided", "reopened", "again", "recovering", "recovered"] as const),
          ...(["bearing", "borne", "settled", "unknown"] as const),
        ] as const
      ).map((which) => ({
        name: which === "unknown" ? "an unknown case" : `the first branch's: ${which}`,
        database: "answers" as const,
        params: branchCaseAt(which),
        cells: branchCaseCells(which === "unknown" ? NOT_FOUND_PRO : ofBranch(200)),
      })),
      {
        name: "one about a payout",
        database: "answers",
        params: branchCaseAt("payout", "paid"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        // It reads there what it owes; its finance reads that with the shop's sums (getBranchFinances).
        name: "one about a sale it was paid for, given back since",
        database: "answers",
        params: branchCaseAt("owing", "paid"),
        cells: paidCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        // Nobody came for it by its last day (FQ135): its shop reads that Mon Bro asks, never its buyer's name.
        name: "one about a purchase nobody collected",
        database: "answers",
        params: branchCaseAt("uncollected", "paid"),
        cells: paidCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        // Nothing there says that there is one: its words are planted for Studio alone.
        name: "one whose decision waits for the partner",
        database: "answers",
        params: branchCaseAt("recorded", "paid"),
        cells: paidCells(ofBranch(200), NOT_FOUND_PRO),
      },
      {
        name: "the case of what it owes, by that case's own id",
        database: "answers",
        params: followingAt,
        cells: paidCells(NOT_FOUND_PRO, NOT_FOUND_PRO),
      },
      {
        // The finance of both is told it isn't this one's.
        name: "one about a payout, asked for at the first branch",
        database: "answers",
        params: branchCaseAt("payout"),
        cells: branchCaseCells(NOT_FOUND_PRO),
      },
      {
        name: "the first branch's dispute, asked for at the second",
        database: "answers",
        params: branchCaseAt("dispute", "second"),
        cells: shopCells({ "cashier.other_branch": FORBIDDEN_PRO }),
      },
    ],
  },
  {
    // « Nouveau dossier » (M19; T7, T14, T54): about a sale of the branch's, once; about the restriction while there's one;
    // about a payout once it's sent, for the owner and finance. A manager opens the one about the `sold` sale, and the
    // owner the one about the payout that's leaving, then the other is told it's there. A sale or a payout that isn't there answers NOT_FOUND naming about, which a guessed branch's answer doesn't:
    // the database suite proves it, and that another branch's is the same (tests/src/support/branch-cases.test.ts).
    operationId: "createBranchCase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: branchCasesAt("first"),
        request: shopsCase("sold", true),
        cells: branchCaseCells(ofBranch(422, "INVALID_REQUEST"), FORBIDDEN_PRO),
      },
      {
        name: "a sale, which a manager writes about before the owner",
        database: "answers",
        params: branchCasesAt("first"),
        request: shopsCase("sold"),
        cells: {
          ...branchCaseCells(ofBranch(201), FORBIDDEN_PRO),
          "staff.owner": ofBranch(409, "STATE_CONFLICT"),
        },
      },
      {
        name: "a sale with a dispute",
        database: "answers",
        params: branchCasesAt("first"),
        request: shopsCase("paid"),
        cells: branchCaseCells(ofBranch(409, "STATE_CONFLICT"), FORBIDDEN_PRO),
      },
      {
        name: "a restriction there isn't",
        database: "answers",
        params: branchCasesAt("first"),
        request: shopsCase("restriction"),
        cells: branchCaseCells(ofBranch(409, "STATE_CONFLICT"), FORBIDDEN_PRO),
      },
      {
        name: "a payout, which the owner writes about before its finance",
        database: "answers",
        params: branchCasesAt("paid"),
        request: payoutsCase("leaving"),
        cells: paidCells(ofBranch(201), ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a payout that has its case",
        database: "answers",
        params: branchCasesAt("paid"),
        request: payoutsCase("received"),
        cells: paidCells(ofBranch(409, "STATE_CONFLICT"), ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "a payout that isn't sent yet",
        database: "answers",
        params: branchCasesAt("paid"),
        request: payoutsCase("prepared"),
        cells: paidCells(ofBranch(409, "STATE_CONFLICT"), ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: branchCasesAt("unknown"),
        request: shopsCase("sold"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // « Envoyer ma réponse » (M19; T7, T9, T54): the shop's words, for it and Studio alone.
    operationId: "addBranchCaseMessage",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: branchCaseAt("dispute"),
        request: shopsAnswer(true),
        cells: branchCaseCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the dispute whose question waits",
        database: "answers",
        params: branchCaseAt("dispute"),
        request: shopsAnswer(),
        cells: branchCaseCells(ofBranch(201)),
      },
      {
        name: "the one decided, whose shop still owes, and is asked about it",
        database: "answers",
        params: branchCaseAt("owing", "paid"),
        request: shopsAnswer(),
        cells: paidCells(ofBranch(201), NOT_FOUND_PRO),
      },
      {
        name: "the case of what it owes, by that case's own id",
        database: "answers",
        params: followingAt,
        request: shopsAnswer(),
        cells: paidCells(NOT_FOUND_PRO, NOT_FOUND_PRO),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: branchCaseAt("unknown"),
        request: shopsAnswer(),
        cells: branchCaseCells(NOT_FOUND_PRO),
      },
    ],
  },
  {
    // Adding to a case (B30; spec §17; T7, T14, T54): its buyer's alone, while it isn't resolved; anyone else
    // NOT_FOUND, before the key is asked for. Before appealSupportCase's row appeals the resolved case.
    operationId: "addSupportCaseMessage",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: caseAt("open"),
        request: caseAddition("open", "keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the owning buyer's photo not yet checked",
        database: "answers",
        params: caseAt("open"),
        request: caseAddition("open", "pending"),
        cells: buyerCells(self(409, "MEDIA_NOT_READY")),
      },
      {
        name: "a text on the case in review",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseAddition("reviewed", "text"),
        cells: buyerCells(self(201)),
      },
      {
        name: "a text on the resolved case",
        database: "answers",
        params: caseAt("resolved"),
        request: caseAddition("resolved", "text"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "a text on the case Studio opened for the owning buyer's account",
        database: "answers",
        params: caseAt("studio"),
        request: caseAddition("studio", "text"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "what the shop owes for the owning buyer's payment",
        database: "answers",
        params: moneyCaseAt("following"),
        request: caseAddition("following", "text"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: caseAddition("open", "text"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
    ],
  },
  {
    // Contesting a resolution (B30 / Recours; spec §17; FQ72; T7, T54): its buyer's alone, once, on a resolved
    // case; anyone else NOT_FOUND, before the key is asked for. Last but the misses: the resolved case
    // appealed, then refused as appealed; Studio's rows after take it and answer the appeal.
    operationId: "appealSupportCase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: caseAt("resolved"),
        request: caseAppeal("keyless"),
        cells: buyerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the open case",
        database: "answers",
        params: caseAt("open"),
        request: caseAppeal("fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the case whose appeal was answered",
        database: "answers",
        params: caseAt("answered"),
        request: caseAppeal("fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the resolved case",
        database: "answers",
        params: caseAt("resolved"),
        request: caseAppeal("fresh"),
        cells: buyerCells(self(201)),
      },
      {
        name: "the resolved case, appealed by the state before",
        database: "answers",
        params: caseAt("resolved"),
        request: caseAppeal("fresh"),
        cells: buyerCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the case Studio opened for the owning buyer's account",
        database: "answers",
        params: caseAt("studio"),
        request: caseAppeal("fresh"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "what the shop owes for the owning buyer's payment",
        database: "answers",
        params: moneyCaseAt("following"),
        request: caseAppeal("fresh"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: caseAppeal("fresh"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
    ],
  },
  {
    // S04's cases (spec §17, §19; FQ71; T9, T13): support's and admin's, each with its account masked, never a
    // statement, a note or evidence in the queue; finance's those about money alone.
    operationId: "listStudioSupportCases",
    states: [
      { name: "the queue", database: "answers", cells: MONEY_CASE_CELLS(studio(200)) },
      {
        name: "the appealed cases of kind other",
        database: "answers",
        request: queried({ state: "appealed", kind: "other" }),
        cells: MONEY_CASE_CELLS(studio(200)),
      },
      {
        name: "the pickup problems",
        database: "answers",
        request: queried({ kind: "pickup_problem" }),
        cells: MONEY_CASE_CELLS(studio(200)),
      },
      {
        // With a next page, so with its cursor.
        name: "a page of one",
        database: "answers",
        request: queried({ limit: "1" }),
        cells: MONEY_CASE_CELLS(studio(200)),
      },
      {
        name: "a cursor at a case that isn't there",
        database: "answers",
        request: () => Promise.resolve({ query: { cursor: `w.${random("cas")}` } }),
        cells: MONEY_CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        // A case finance doesn't read is no cursor of its own, like one that isn't there (T7).
        name: "a cursor at a case that isn't about money",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: `w.${planted(world).cases.open}` } }),
        cells: { ...CASE_CELLS(studio(200)), "studio.finance": studio(422, "INVALID_REQUEST") },
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: MONEY_CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A case in S04 (spec §17, §19; T9, T13, T14): support's and admin's, its account masked, its evidence
    // signed for the operator and the read audited, its notes and reasons theirs alone; one about money finance's
    // too, any other missing to it.
    operationId: "getStudioSupportCase",
    states: [
      {
        name: "the open case, with a photo",
        database: "answers",
        params: caseAt("open"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the case in review, with a note",
        database: "answers",
        params: caseAt("reviewed"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the resolved case, appealed",
        database: "answers",
        params: caseAt("resolved"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the case appealed, waiting for an answer",
        database: "answers",
        params: caseAt("appealed"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the case resolved, appealed and answered",
        database: "answers",
        params: caseAt("answered"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the pickup problem holding the counter reservation",
        database: "answers",
        params: caseAt("held"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the case about the owning buyer's request",
        database: "answers",
        params: caseAt("requested"),
        cells: CASE_CELLS(studio(200)),
      },
      {
        name: "the case Studio opened for an account",
        database: "answers",
        params: caseAt("studio"),
        cells: CASE_CELLS(studio(200)),
      },
      ...[
        ...(["dispute", "sale", "decided", "reopened", "again", "recovering", "recovered", "bearing"] as const),
        ...(["borne", "settled", "payout", "owing", "following", "recorded", "uncollected"] as const),
      ].map((which) => ({
        name: which === "payout" ? "the shop's case about its payout" : `the case about a sale: ${which}`,
        database: "answers" as const,
        params: moneyCaseAt(which),
        cells: MONEY_CASE_CELLS(studio(200)),
      })),
      {
        // With the shop's reason and the name of who gave it, which nobody outside Studio reads (FQ140).
        name: "the case about a piece its shop couldn't supply",
        database: "answers",
        params: (world) => ({ case_id: planted(world).campaigns.unsupplied }),
        cells: MONEY_CASE_CELLS(studio(200)),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        cells: CASE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A step on a case (S04; spec §17, §19; FQ71; T9, T54): support's and admin's, each at the case's version
    // now; a note in any state, Studio's alone; words to the buyer while it isn't resolved, on a case the buyer
    // opened; taking an open or appealed case. The appealed case taken by both, the pickup problem's buyer
    // written to.
    operationId: "updateStudioSupportCase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseStep("reviewed", "note", "keyless"),
        cells: CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseStep("reviewed", "note", "unmatched"),
        cells: CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a version the case hasn't reached",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseStep("reviewed", "note", "stale"),
        cells: CASE_CELLS(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "a note on the case in review",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseStep("reviewed", "note"),
        cells: CASE_CELLS(studio(201)),
      },
      {
        name: "taking the case in review",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseStep("reviewed", "take"),
        cells: CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "words to the buyer on the case resolved and answered",
        database: "answers",
        params: caseAt("answered"),
        request: caseStep("answered", "message"),
        cells: CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "taking the appealed case",
        database: "answers",
        params: caseAt("resolved"),
        request: caseStep("resolved", "take"),
        cells: CASE_CELLS(studio(201)),
      },
      {
        name: "words to the buyer on the pickup problem",
        database: "answers",
        params: caseAt("held"),
        request: caseStep("held", "message"),
        cells: CASE_CELLS(studio(201)),
      },
      {
        name: "a note on the case about the owning buyer's request",
        database: "answers",
        params: caseAt("requested"),
        request: caseStep("requested", "note"),
        cells: CASE_CELLS(studio(201)),
      },
      {
        name: "a note on the case Studio opened for an account",
        database: "answers",
        params: caseAt("studio"),
        request: caseStep("studio", "note"),
        cells: CASE_CELLS(studio(201)),
      },
      {
        name: "words to the buyer on the case Studio opened for an account",
        database: "answers",
        params: caseAt("studio"),
        request: caseStep("studio", "message"),
        cells: CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a note on the case about what the owning buyer paid",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "note"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "words to a buyer on the shop's own case, which has none",
        database: "answers",
        params: moneyCaseAt("sale"),
        request: moneyCaseStep("sale", "words to nobody"),
        cells: MONEY_CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        // Its buyer never reads that it's there (0064).
        name: "words to a buyer on the case of the payment taken back",
        database: "answers",
        params: moneyCaseAt("recovering"),
        request: moneyCaseStep("recovering", "words to nobody"),
        cells: MONEY_CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a note on the case of what a shop owes",
        database: "answers",
        params: moneyCaseAt("following"),
        request: moneyCaseStep("following", "note"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: caseStep("reviewed", "note"),
        cells: CASE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Words to the shop (S07; FQ71; T9, T54), all three's on a case about money: the shop's and Studio's, never its buyer's.
    // After addBranchCaseMessage's row answers the question that waited.
    operationId: "writeToStudioCaseShop",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "shop", "keyless"),
        cells: MONEY_CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      ...(["stale", "unmatched"] as const).map((kind) => ({
        name: `the dispute, ${kind}`,
        database: "answers" as const,
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "shop", kind),
        cells: MONEY_CASE_CELLS(kind === "stale" ? studio(409, "VERSION_CONFLICT") : studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "the owning buyer's case about what they paid",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "shop"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "the case of the payment taken back",
        database: "answers",
        params: moneyCaseAt("recovering"),
        request: moneyCaseStep("recovering", "shop"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "the case of what a shop owes, which it reads in the one decided",
        database: "answers",
        params: moneyCaseAt("following"),
        request: moneyCaseStep("following", "shop"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "a case about something else, missing to finance",
        database: "answers",
        params: caseAt("reviewed"),
        request: moneyCaseStep("reviewed", "shop"),
        cells: CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: moneyCaseStep("dispute", "shop"),
        cells: MONEY_CASE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Prochaine nouvelle à l'acheteur le… » (S07; spec §19; T54): a date its buyer reads.
    operationId: "promiseStudioCaseNews",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "news", "keyless"),
        cells: MONEY_CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
      ...(["stale", "unmatched"] as const).map((kind) => ({
        name: `the dispute, ${kind}`,
        database: "answers" as const,
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "news", kind),
        cells: MONEY_CASE_CELLS(kind === "stale" ? studio(409, "VERSION_CONFLICT") : studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "the owning buyer's case about what they paid",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: moneyCaseStep("dispute", "news"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "a case about something else, missing to finance",
        database: "answers",
        params: caseAt("reviewed"),
        request: moneyCaseStep("reviewed", "news"),
        cells: CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the case of what a shop owes, which has no buyer to tell",
        database: "answers",
        params: moneyCaseAt("following"),
        request: moneyCaseStep("following", "news"),
        cells: MONEY_CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: moneyCaseStep("dispute", "news"),
        cells: MONEY_CASE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // A proof to upload (S07; T14, T15, T54): each operator's own; the receipt keeps its id, never the signed URL.
    operationId: "createStudioProofUpload",
    states: [
      ...(["fresh", "replay"] as const).map((kind) => ({
        name: kind === "fresh" ? "a PDF" : "the same key and body again, before the file arrived",
        database: "answers" as const,
        request: proofUploadRequest(kind),
        cells: MONEY_CASE_CELLS(studio(201)),
      })),
      {
        name: "the same key with another size",
        database: "answers",
        request: proofUploadRequest("mismatch"),
        cells: MONEY_CASE_CELLS(studio(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: proofUploadRequest("keyless"),
        cells: MONEY_CASE_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Whether it can be attached (S07; T7): its operator's alone; another operator's, and any other upload, missing.
    operationId: "getStudioProofUpload",
    states: [
      ...(["studio.support", "studio.finance", "studio.admin"] as const).flatMap((role) =>
        (["spare", "waiting"] as const).map((which) => ({
          name: `${role}'s, ${which}`,
          database: "answers" as const,
          params: (world: World) => ({ upload_id: planted(world).proofs[which][role] }),
          cells: { ...MONEY_CASE_CELLS(studio(404, "NOT_FOUND")), [role]: studio(200) },
        })),
      ),
      {
        name: "a buyer's photo of evidence",
        database: "answers",
        params: (world) => ({ upload_id: planted(world).cases.spare }),
        cells: MONEY_CASE_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "an unknown upload",
        database: "answers",
        params: () => ({ upload_id: unknownId("upl") }),
        cells: MONEY_CASE_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Attaching them to a case about money (S07; FQ71; T9, T14, T54): all three's, the files for finance and administration
    // alone, and neither side's to read (getBranchCase's row above, getSupportCase's after). Another operator's proof, or
    // one on a case already, answers NOT_FOUND naming proof_upload_ids: the database suite proves it
    // (tests/src/support/proofs.test.ts).
    operationId: "addStudioCaseProofs",
    states: [
      ...(["keyless", "stale", "unmatched"] as const).map((kind) => ({
        name: `the case of the payment taken back, ${kind}`,
        database: "answers" as const,
        params: moneyCaseAt("recovering"),
        request: caseProofs("recovering", "ready", kind),
        cells: MONEY_CASE_CELLS(kind === "stale" ? studio(409, "VERSION_CONFLICT") : studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "a proof not checked yet",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: caseProofs("dispute", "waiting"),
        cells: MONEY_CASE_CELLS(studio(409, "MEDIA_NOT_READY")),
      },
      {
        name: "a case about something else, missing to finance",
        database: "answers",
        params: caseAt("reviewed"),
        request: caseProofs("reviewed"),
        cells: CASE_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a proof in the case of what a shop owes",
        database: "answers",
        params: moneyCaseAt("following"),
        request: caseProofs("following", "other"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: caseProofs("dispute"),
        cells: MONEY_CASE_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "the owning buyer's case about what they paid",
        database: "answers",
        params: moneyCaseAt("dispute"),
        request: caseProofs("dispute"),
        cells: MONEY_CASE_CELLS(studio(201)),
      },
    ],
  },
  {
    // What a decision about a shop's money would move (S07; FQ128; T32): an admin's alone; support and finance FORBIDDEN
    // before anything is looked up.
    operationId: "previewStudioCaseDecision",
    states: [
      {
        name: "the case that waits for a decision",
        database: "answers",
        params: moneyCaseAt("undecided"),
        cells: ADMIN_ONLY(studio(200)),
      },
      {
        name: "the case decided",
        database: "answers",
        params: moneyCaseAt("decided"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the case of the payment taken back, which nobody decides",
        database: "answers",
        params: moneyCaseAt("recovering"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a case about something else",
        database: "answers",
        params: caseAt("reviewed"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the case of what a shop owes, which nobody decides",
        database: "answers",
        params: moneyCaseAt("following"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the case whose decision waits for the partner",
        database: "answers",
        params: moneyCaseAt("recorded"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Deciding it (S07; spec §17; FQ71, FQ128; T9, T39, T54), an admin's alone, as previewed: the money given back, so the
    // shop may contest it (appealBranchCase's row, next). Another operator's preview answers NOT_FOUND naming preview_id,
    // and so does another case's for the case of what a shop owes, which nobody previews: the database suite proves it
    // (tests/src/support/decisions.test.ts, paid-decisions.test.ts).
    operationId: "decideStudioCase",
    states: [
      ...(["keyless", "stale", "unmatched"] as const).map((kind) => ({
        name: `the case that waits for a decision, ${kind}`,
        database: "answers" as const,
        params: moneyCaseAt("undecided"),
        request: shopsMoney("undecided", kind),
        cells: ADMIN_ONLY(kind === "stale" ? studio(409, "VERSION_CONFLICT") : studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "the case that waits for a decision",
        database: "answers",
        params: moneyCaseAt("undecided"),
        request: shopsMoney("undecided"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the case decided before",
        database: "answers",
        params: moneyCaseAt("decided"),
        request: shopsMoney("decided"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the case whose decision waits for the partner",
        database: "answers",
        params: moneyCaseAt("recorded"),
        request: shopsMoney("recorded"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: shopsMoney("decided"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // « Contester cette décision » (M19; FQ128; T7, T9, T54), once, about what decideStudioCase's row gave back: a manager
    // before the owner. Its customer reads nothing of it (getSupportCase and listMySupportCases, after).
    operationId: "appealBranchCase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: branchCaseAt("undecided"),
        request: shopsAppeal(true),
        cells: branchCaseCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the decision, which a manager contests before the owner",
        database: "answers",
        params: branchCaseAt("undecided"),
        request: shopsAppeal(),
        cells: { ...branchCaseCells(ofBranch(201)), "staff.owner": ofBranch(409, "STATE_CONFLICT") },
      },
      {
        name: "a decision contested and answered already",
        database: "answers",
        params: branchCaseAt("decided"),
        request: shopsAppeal(),
        cells: branchCaseCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the case of what it owes, by that case's own id",
        database: "answers",
        params: followingAt,
        request: shopsAppeal(),
        cells: paidCells(NOT_FOUND_PRO, NOT_FOUND_PRO),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: branchCaseAt("unknown"),
        request: shopsAppeal(),
        cells: branchCaseCells(NOT_FOUND_PRO),
      },
    ],
  },
  {
    // Deciding a case (S04; spec §14, §17, §19; FQ71 to FQ73; T9, T54): an admin's alone, at the case's version
    // now; support and finance FORBIDDEN before anything is looked up. The pickup problem holding the counter
    // reservation: closed refused while it holds it, then resolved with the hold lifted, then refused as
    // resolved; the appealed case's appeal answered; the open case, the case about a request and the case
    // Studio opened closed. The buyer's reads of their cases come after (getSupportCase, listMySupportCases).
    operationId: "resolveStudioSupportCase",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: caseAt("open"),
        request: caseDecision("open", "closed", "keyless"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "the pickup problem closed while it holds its reservation",
        database: "answers",
        params: caseAt("held"),
        request: caseDecision("held", "closed"),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "the pickup problem resolved with the hold lifted",
        database: "answers",
        params: caseAt("held"),
        request: caseDecision("held", "hold_lifted"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the pickup problem, resolved by the state before",
        database: "answers",
        params: caseAt("held"),
        request: caseDecision("held", "closed"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the appealed case's appeal answered",
        database: "answers",
        params: caseAt("resolved"),
        request: caseDecision("resolved", "answer_appeal"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a version the open case hasn't reached",
        database: "answers",
        params: caseAt("open"),
        request: caseDecision("open", "closed", "stale"),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "the open case closed",
        database: "answers",
        params: caseAt("open"),
        request: caseDecision("open", "closed"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the case about the owning buyer's request closed",
        database: "answers",
        params: caseAt("requested"),
        request: caseDecision("requested", "closed"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the case Studio opened for an account closed",
        database: "answers",
        params: caseAt("studio"),
        request: caseDecision("studio", "closed"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the case of what a shop owes, which that money ends",
        database: "answers",
        params: moneyCaseAt("following"),
        request: caseDecision("following", "closed"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: caseDecision("open", "closed"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The buyer's cases (B30, Moi; spec §17; T7): each account's own, never one Studio opened for it, never a
    // note or who acted; a cursor not one of the caller's cases INVALID_REQUEST, as an id nobody holds. After
    // Studio's rows, so the cases hold their notes, reasons and decisions.
    operationId: "listMySupportCases",
    states: [
      {
        name: "the caller's own",
        database: "answers",
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "the caller's own resolved",
        database: "answers",
        request: queried({ state: "resolved" }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "after the owning buyer's open case",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).cases.open } }),
        cells: { ...byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED), "buyer.owner": self(200) },
      },
      {
        name: "after the case Studio opened for the owning buyer's account",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).cases.studio } }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A case (B30; spec §17; T7, T9, T14): its buyer's alone, its evidence signed for them, its history without
    // Studio's notes or who acted, its resolution without its reason; anyone else's, and one Studio opened for
    // the account, NOT_FOUND, as for a missing one. After Studio's rows, so each case holds what they wrote.
    operationId: "getSupportCase",
    states: [
      {
        name: "the case with a photo, closed by Studio",
        database: "answers",
        params: caseAt("open"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the case in review, with Studio's notes and words",
        database: "answers",
        params: caseAt("reviewed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the case appealed, taken and answered by Studio's rows",
        database: "answers",
        params: caseAt("resolved"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the case appealed, waiting for an answer",
        database: "answers",
        params: caseAt("appealed"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the case resolved, appealed and answered",
        database: "answers",
        params: caseAt("answered"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the pickup problem, its hold lifted",
        database: "answers",
        params: caseAt("held"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the case about the owning buyer's request, closed",
        database: "answers",
        params: caseAt("requested"),
        cells: buyerCells(self(200)),
      },
      {
        name: "the case Studio opened for the owning buyer's account",
        database: "answers",
        params: caseAt("studio"),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      ...(["dispute", "decided", "undecided", "reopened", "again", "owing", "recorded"] as const).map((which) => ({
        name: `the owning buyer's about what they paid: ${which}, and all its shop wrote and was told`,
        database: "answers" as const,
        params: moneyCaseAt(which),
        cells: buyerCells(self(200)),
      })),
      ...(["sale", "payout", "recovering", "recovered", "bearing", "borne", "settled", "following"] as const).map(
        (which) => ({
          name: {
            sale: "the shop's own case about a sale",
            payout: "the shop's own case about a payout",
            recovering: "the owning buyer's payment taken back: recovering",
            recovered: "the owning buyer's payment taken back: recovered",
            bearing: "the owning buyer's payment taken back: bearing",
            borne: "the owning buyer's payment taken back: borne",
            settled: "the owning buyer's payment taken back: settled",
            following: "what the shop owes for the owning buyer's payment",
          }[which],
          database: "answers" as const,
          params: moneyCaseAt(which),
          cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
        }),
      ),
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
    ],
  },
  {
    // The answer to the shop's appeal of appealBranchCase's row (S07; FQ128; T9, T54): an admin's alone, the shop's to
    // read, never its customer's, whose own reads above were made while it waited.
    operationId: "answerStudioShopAppeal",
    states: [
      ...(["keyless", "stale", "unmatched"] as const).map((kind) => ({
        name: `the contested decision, ${kind}`,
        database: "answers" as const,
        params: moneyCaseAt("undecided"),
        request: shopsAppealAnswer("undecided", kind),
        cells: ADMIN_ONLY(kind === "stale" ? studio(409, "VERSION_CONFLICT") : studio(422, "INVALID_REQUEST")),
      })),
      {
        name: "the contested decision",
        database: "answers",
        params: moneyCaseAt("undecided"),
        request: shopsAppealAnswer("undecided"),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "a decision whose appeal has its answer",
        database: "answers",
        params: moneyCaseAt("decided"),
        request: shopsAppealAnswer("decided"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the case of what a shop owes, which no shop contests",
        database: "answers",
        params: moneyCaseAt("following"),
        request: shopsAppealAnswer("following"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an unknown case",
        database: "answers",
        params: () => ({ case_id: unknownId("cas") }),
        request: shopsAppealAnswer("decided"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S04 / Recherche masquée (spec §19, §32; T13): support's and admin's, in the body, masked accounts alone,
    // each with its cases not resolved; finance FORBIDDEN before anything is looked up. After the case rows,
    // so the owning buyer's account has Studio's cases and the buyer's.
    operationId: "searchStudioAccounts",
    states: [
      {
        name: "the owning buyer's number's last six digits",
        database: "answers",
        request: accountSearch("digits"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the owning buyer's account reference",
        database: "answers",
        request: accountSearch("account"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a reference of a case Studio opened for the account",
        database: "answers",
        request: accountSearch("case"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the counter reservation's purchase reference",
        database: "answers",
        request: accountSearch("purchase"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a reference nothing has",
        database: "answers",
        request: accountSearch("unknown"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "three digits, too few",
        database: "answers",
        request: accountSearch("short"),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S04: a case Studio opens for an account (spec §32), support's and admin's, Studio's alone (its buyer
    // never reads it, T7), never on the caller's own; finance FORBIDDEN before anything is looked up.
    operationId: "createStudioSupportCase",
    states: [
      {
        name: "for the owning buyer's account",
        database: "answers",
        request: studioCaseRequest("fresh"),
        cells: DOSSIER_CELLS(studio(201)),
      },
      {
        name: "for an account that isn't there",
        database: "answers",
        request: studioCaseRequest("unknown"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "for the caller's own account (ADR-058; slice 8's part 3)",
        database: "answers",
        request: studioCaseRequest("own"),
        cells: DOSSIER_CELLS(FORBIDDEN_STUDIO),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: studioCaseRequest("keyless"),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S04 / Motif d'accès (spec §19, §32; T13; ADR-058): an account opened through a case of its own not
    // resolved, with a reason, audited, the access the operator's own; finance FORBIDDEN before anything is
    // looked up.
    operationId: "openStudioAccount",
    states: [
      {
        name: "the owning buyer's account, through a case Studio opened for it",
        database: "answers",
        request: accessRequest("fresh"),
        cells: DOSSIER_CELLS(studio(201)),
      },
      {
        name: "the other buyer's account, through the owning buyer's case",
        database: "answers",
        request: accessRequest("other"),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "the owning buyer's account, through a resolved case",
        database: "answers",
        request: accessRequest("resolved"),
        cells: DOSSIER_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an account that isn't there",
        database: "answers",
        request: accessRequest("unknown"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: accessRequest("keyless"),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S04 / Compte (T7, T13; ADR-058): the account through the operator's own access, masked; another
    // operator's access NOT_FOUND, as one that isn't there; an access past its hour STATE_CONFLICT.
    operationId: "getStudioAccount",
    states: [
      {
        name: "support's access",
        database: "answers",
        params: accessAt("support"),
        cells: accessCells("support", studio(200)),
      },
      {
        name: "admin's access",
        database: "answers",
        params: accessAt("admin"),
        cells: accessCells("admin", studio(200)),
      },
      {
        name: "support's access, past its hour",
        database: "answers",
        params: accessAt("ended"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "support's access, its case resolved since",
        database: "answers",
        params: accessAt("closed"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "an access never opened",
        database: "answers",
        params: accessAt("unknown"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // S04 (spec §32): the account's app sessions revoked through the operator's own access, with a reason;
    // another operator's access NOT_FOUND; an access past its hour STATE_CONFLICT.
    operationId: "revokeStudioAccountSessions",
    states: [
      {
        name: "support's access",
        database: "answers",
        params: accessAt("support"),
        request: accountAction("revoke"),
        cells: accessCells("support", studio(201)),
      },
      {
        name: "admin's access",
        database: "answers",
        params: accessAt("admin"),
        request: accountAction("revoke"),
        cells: accessCells("admin", studio(201)),
      },
      {
        name: "support's access, past its hour",
        database: "answers",
        params: accessAt("ended"),
        request: accountAction("revoke"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "support's access, its case resolved since",
        database: "answers",
        params: accessAt("closed"),
        request: accountAction("revoke"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: accessAt("support"),
        request: accountAction("revoke", true),
        cells: accessCells("support", studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S04 / Récupération ou suppression (spec §32): a request recorded through the operator's own access, with
    // a reason; the state the account already has STATE_CONFLICT; another operator's access NOT_FOUND; an
    // access past its hour STATE_CONFLICT.
    operationId: "recordStudioAccountRequest",
    states: [
      {
        name: "a recovery, through support's access",
        database: "answers",
        params: accessAt("support"),
        request: accountAction("recovery"),
        cells: accessCells("support", studio(201)),
      },
      {
        name: "a recovery again, already recorded",
        database: "answers",
        params: accessAt("support"),
        request: accountAction("recovery"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a deletion, through admin's access",
        database: "answers",
        params: accessAt("admin"),
        request: accountAction("deletion"),
        cells: accessCells("admin", studio(201)),
      },
      {
        name: "support's access, past its hour",
        database: "answers",
        params: accessAt("ended"),
        request: accountAction("recovery"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "support's access, its case resolved since",
        database: "answers",
        params: accessAt("closed"),
        request: accountAction("recovery"),
        cells: accessCells("support", studio(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: accessAt("support"),
        request: accountAction("deletion", true),
        cells: accessCells("support", studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // S04 / Avis signalés (spec §19, §20; FQ44, FQ71, FQ91; T9, T13; slice 8's part 3): support's and admin's,
    // open first, each report with the review as written, its response and the report's note, never the buyer,
    // the purchase or who reported it; finance FORBIDDEN. The world's two, the open one and the one decided by
    // Studio's hiding, and the handed purchase's review the rows before reported.
    operationId: "listStudioReviewReports",
    states: [
      { name: "the queue", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the decided ones",
        database: "answers",
        request: queried({ state: "decided" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the world's first branch's",
        database: "answers",
        request: ({ world }: CellContext): Promise<Prepared> =>
          Promise.resolve({ query: { branch_id: planted(world).shops.branch } }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A reported review in S04 (spec §19, §20; FQ91; T7, T9, T13): support's and admin's; finance FORBIDDEN
    // before anything is looked up; a guessed one NOT_FOUND.
    operationId: "getStudioReviewReport",
    states: [
      {
        name: "the open report of the storefront's visible review",
        database: "answers",
        params: reportAt("reviews", "open"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the report Studio decided by hiding the review",
        database: "answers",
        params: reportAt("reviews", "decided"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown report",
        database: "answers",
        params: () => ({ report_id: unknownId("rrp") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Deciding a reported review (S04; spec §19, §20; FQ91; T54): the admin's, once, kept or hidden with a
    // reason; support and finance FORBIDDEN before anything is looked up; a decided one STATE_CONFLICT. Last:
    // the visible review's open report, kept, so the storefront stays as planted.
    operationId: "decideStudioReviewReport",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: reportAt("reviews", "open"),
        request: moderating("kept", true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown report",
        database: "answers",
        params: () => ({ report_id: unknownId("rrp") }),
        request: moderating("hidden"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "the report Studio decided already",
        database: "answers",
        params: reportAt("reviews", "decided"),
        request: moderating("kept"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the visible review's open report, kept",
        database: "answers",
        params: reportAt("reviews", "open"),
        request: moderating("kept"),
        cells: ADMIN_ONLY(studio(201)),
      },
    ],
  },
  {
    // S04 / Messages signalés (spec §19; FQ71; T9, T10, T13; slice 8's part 3): support's and admin's, open
    // first, each report with the message as it was sent and the thread's two sides by their side alone, never
    // an account; finance FORBIDDEN. The world's two, and those that `reportThreadMessage`'s rows made in the other parts'
    // worlds, when they were played before.
    operationId: "listStudioMessageReports",
    states: [
      { name: "the queue", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the decided ones",
        database: "answers",
        request: queried({ state: "decided" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A reported message in S04 by its id (spec §19; T7, T13; part 4, for the web lane's page of its own):
    // support's and admin's, as the queue lists it; finance FORBIDDEN before anything is looked up; a guessed
    // one NOT_FOUND.
    operationId: "getStudioMessageReport",
    states: [
      {
        name: "the place's clerk's open report of the buyer's question",
        database: "answers",
        params: reportAt("messages", "open"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the report Studio decided by hiding the message",
        database: "answers",
        params: reportAt("messages", "decided"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown report",
        database: "answers",
        params: () => ({ report_id: unknownId("rpt") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Deciding a reported message (S04; spec §19; T13, T54): the admin's, once, with every open report of the
    // message; support and finance FORBIDDEN before anything is looked up; a decided one STATE_CONFLICT. Last:
    // the place's clerk's report of the buyer's question, hidden, so both sides read it empty.
    operationId: "decideStudioMessageReport",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: reportAt("messages", "open"),
        request: moderating("hidden", true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown report",
        database: "answers",
        params: () => ({ report_id: unknownId("rpt") }),
        request: moderating("hidden"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "the report Studio decided already",
        database: "answers",
        params: reportAt("messages", "decided"),
        request: moderating("kept"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the place's clerk's open report of the buyer's question, hidden",
        database: "answers",
        params: reportAt("messages", "open"),
        request: moderating("hidden"),
        cells: ADMIN_ONLY(studio(201)),
      },
    ],
  },
  {
    // S04's reports of what shops say of their products (ADR-092; spec §19; T9, T13): support's and admin's, open first,
    // each with the details as they are, never an account; finance FORBIDDEN. The world's two, and those that
    // `reportShopDetails`' rows made.
    operationId: "listStudioDetailsReports",
    states: [
      { name: "the queue", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the decided ones",
        database: "answers",
        request: queried({ state: "decided" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // One of them by its id (S04; T7, T13): as the queue lists it; finance FORBIDDEN before anything is looked up.
    operationId: "getStudioDetailsReport",
    states: [
      {
        name: "the buyer's open report",
        database: "answers",
        params: detailsReportAt("open"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the report Studio decided by taking them off",
        database: "answers",
        params: detailsReportAt("decided"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the report of what a shop says of itself, without a product",
        database: "answers",
        params: detailsReportAt("page"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown report",
        database: "answers",
        params: () => ({ report_id: unknownId("drp") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The reported recording, heard at the press (S04; T7, T14), hidden details' included.
    operationId: "getStudioDetailsRecording",
    states: [
      {
        name: "the buyer's open report's",
        database: "answers",
        params: detailsReportAt("open"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the decided report's, of details taken off",
        database: "answers",
        params: detailsReportAt("decided"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "what a shop says of itself, reported",
        database: "answers",
        params: detailsReportAt("page"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown report's",
        database: "answers",
        params: () => ({ report_id: unknownId("drp") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Deciding one (S04; spec §19; T13, T54): the admin's, once, with every open report of those details; support and
    // finance FORBIDDEN before anything is looked up; a decided one STATE_CONFLICT. Last: the details taken off, and with
    // them their place beside the price.
    operationId: "decideStudioDetailsReport",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: detailsReportAt("open"),
        request: moderating("hidden", true, STUDIO_DETAILS),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown report",
        database: "answers",
        params: () => ({ report_id: unknownId("drp") }),
        request: moderating("hidden", false, STUDIO_DETAILS),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "the report Studio decided already",
        database: "answers",
        params: detailsReportAt("decided"),
        request: moderating("kept", false, STUDIO_DETAILS),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the buyer's open report, the details taken off",
        database: "answers",
        params: detailsReportAt("open"),
        request: moderating("hidden", false, STUDIO_DETAILS),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "the report of what a shop says of itself, taken off its page",
        database: "answers",
        params: detailsReportAt("page"),
        request: moderating("hidden", false, STUDIO_DETAILS),
        cells: ADMIN_ONLY(studio(201)),
      },
    ],
  },
  {
    // S05 / Demandes (spec §19; ux §19; FQ71; T8, T9, T13; slice 8's part 4): support's and admin's, one row per
    // reported request, open first, its product and its buyer's account reference, never its budget; finance
    // FORBIDDEN. The world's three, and the other parts' worlds', those their rows reported (`reportIntent`)
    // among them.
    operationId: "listStudioIntentReports",
    states: [
      { name: "the queue", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the decided ones",
        database: "answers",
        request: queried({ state: "decided" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the requests' zone's",
        database: "answers",
        request: ({ world }: CellContext): Promise<Prepared> =>
          Promise.resolve({ query: { zone_id: planted(world).requests.zone } }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A reported request in S05 (spec §19; T7, T8, T9, T13, T14): support's and admin's: its terms, its buyer by
    // reference, its reports with their notes, its offers by branch with their totals, its decisions; never its
    // budget. One no one reported answers as an unknown one; finance FORBIDDEN before anything is looked up.
    operationId: "getStudioIntent",
    states: [
      {
        name: "the open reported request",
        database: "answers",
        params: flaggedAt("flagged"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the dismissed one",
        database: "answers",
        params: flaggedAt("dismissed"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      { name: "the removed one", database: "answers", params: flaggedAt("removed"), cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "a request no one reported",
        database: "answers",
        params: flaggedAt("editing"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "an unknown request",
        database: "answers",
        params: () => ({ intent_id: unknownId("int") }),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // What removing a reported request would do (S05; ux §19; T8): support's and admin's, each their own preview,
    // its open offers by branch and the counts, never the budget; removed STATE_CONFLICT; one no one reported
    // NOT_FOUND, as an unknown one.
    operationId: "previewStudioIntentRemoval",
    states: [
      {
        name: "the open reported request",
        database: "answers",
        request: previewOf("flagged"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "the removed one",
        database: "answers",
        request: previewOf("removed"),
        cells: DOSSIER_CELLS(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "a request no one reported",
        database: "answers",
        request: previewOf("editing"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
      {
        name: "an unknown request",
        database: "answers",
        request: previewOf("unknown"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Dismissing a request's open reports (S05; spec §19; FQ71; T54): the admin's, naming every open one, with a
    // reason; support and finance FORBIDDEN before anything is looked up; nothing open, or removed,
    // STATE_CONFLICT. Last: `flagged`'s report dismissed, the request left open for the removal's rows.
    operationId: "dismissStudioIntentReports",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: flaggedAt("flagged"),
        request: dismissing("flagged", true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "a request no one reported",
        database: "answers",
        params: flaggedAt("editing"),
        request: dismissing("flagged"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "the dismissed request, nothing open",
        database: "answers",
        params: flaggedAt("dismissed"),
        request: dismissing("dismissed"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the removed request",
        database: "answers",
        params: flaggedAt("removed"),
        request: dismissing("removed"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the open reported request's report, dismissed",
        database: "answers",
        params: flaggedAt("flagged"),
        request: dismissing("flagged"),
        cells: ADMIN_ONLY(studio(201)),
      },
    ],
  },
  {
    // Removing a reported request (S05; spec §19; FQ69, FQ71, FQ74; T54): the admin's, as the admin's own
    // preview counted it, with a reason; support and finance FORBIDDEN before anything is looked up; another
    // operator's preview NOT_FOUND, as an unknown one; one whose counts moved or past its ten minutes
    // PREVIEW_STALE. Last: `flagged` removed, its offer suspended.
    operationId: "removeStudioIntent",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: removing("own", true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown preview",
        database: "answers",
        request: removing("unknown"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "the world's support's preview",
        database: "answers",
        request: removing("other"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "a preview whose counts moved",
        database: "answers",
        request: removing("stale"),
        cells: ADMIN_ONLY(studio(409, "PREVIEW_STALE")),
      },
      {
        name: "a preview past its ten minutes",
        database: "answers",
        request: removing("expired"),
        cells: ADMIN_ONLY(studio(409, "PREVIEW_STALE")),
      },
      {
        name: "the open reported request, as previewed",
        database: "answers",
        request: removing("own"),
        cells: ADMIN_ONLY(studio(201)),
      },
    ],
  },
  {
    // S05 / Prix du Jour (spec §19, §35; FQ118, FQ121; T7, T9): support's and admin's, the day's prices drawn or those
    // checked, with the 30 days' figure; finance FORBIDDEN. The world's two and one, and the other parts' worlds'.
    operationId: "listStudioPriceChecks",
    states: [
      { name: "the prices to check", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "the prices checked",
        database: "answers",
        request: queried({ state: "checked" }),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A price drawn (S05; FQ119; T7, T9): with where to go, then what was found, the note and who recorded it, for
    // support and admin; a guessed one NOT_FOUND.
    operationId: "getStudioPriceCheck",
    states: [
      {
        name: "one to check, buyers reading it",
        database: "answers",
        params: checkAt("open"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "one that took its price down",
        database: "answers",
        params: checkAt("done"),
        cells: DOSSIER_CELLS(studio(200)),
      },
      {
        name: "an unknown check",
        database: "answers",
        params: checkAt("unknown"),
        cells: DOSSIER_CELLS(studio(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // Recording what a check found (S05; FQ120, FQ121; T54): the admin's, once; support and finance FORBIDDEN before
    // anything is looked up. Last: the suspended branch's price, which no buyer reads, taken down, so the others stay.
    operationId: "recordStudioPriceCheck",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: checkAt("closed"),
        request: finding("honoured", true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown check",
        database: "answers",
        params: checkAt("unknown"),
        request: finding("honoured"),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "one checked already",
        database: "answers",
        params: checkAt("done"),
        request: finding("honoured"),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
      {
        name: "the suspended branch's price, not honoured",
        database: "answers",
        params: checkAt("closed"),
        request: finding("different_amount"),
        cells: ADMIN_ONLY(studio(201)),
      },
    ],
  },
  {
    // S05 / Baisses de prix (ADR-099, FQ163; T7, T9): support's and admin's, the prices cut by more than half, what they were
    // and what they are; finance FORBIDDEN. Never who follows the shop. The world's two, and the other parts' worlds'.
    operationId: "listStudioPriceDrops",
    states: [
      { name: "those nobody has shown yet", database: "answers", cells: DOSSIER_CELLS(studio(200)) },
      {
        name: "a cursor that isn't one",
        database: "answers",
        request: queried({ cursor: "not an id" }),
        cells: DOSSIER_CELLS(studio(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // Showing one to the shop's followers (S05; FQ121; T54): the admin's; support and finance FORBIDDEN before anything is
    // looked up. The followers' page then says it, as the news' row reads it.
    operationId: "showStudioPriceDrop",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: dropAt("shown"),
        request: showing(2, true),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "no If-Match",
        database: "answers",
        params: dropAt("shown"),
        request: showing(undefined),
        cells: ADMIN_ONLY(studio(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown price",
        database: "answers",
        params: dropAt("unknown"),
        request: showing(2),
        cells: ADMIN_ONLY(studio(404, "NOT_FOUND")),
      },
      {
        name: "another amount than the one read",
        database: "answers",
        params: dropAt("held"),
        request: showing(1),
        cells: ADMIN_ONLY(studio(409, "VERSION_CONFLICT")),
      },
      {
        name: "one to look at",
        database: "answers",
        params: dropAt("shown"),
        request: showing(2),
        cells: ADMIN_ONLY(studio(201)),
      },
      {
        name: "one shown already",
        database: "answers",
        params: dropAt("shown"),
        request: showing(2),
        cells: ADMIN_ONLY(studio(409, "STATE_CONFLICT")),
      },
    ],
  },
  {
    // What joining would commit them to (B17; T7, T18, T33): their own alone, and it holds nothing.
    operationId: "createCampaignQuote",
    states: [
      {
        name: "the shop that's paid's",
        database: "answers",
        params: buyersPlan("shown"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: ownShopCells(self(201)),
      },
      {
        name: "one whose shop has moved since and said so: the address they collect at, and that it changed",
        database: "answers",
        params: buyersPlan("resettled"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: ownShopCells(self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: buyersPlan("shown"),
        cells: joinerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "the one both buyers have a place in",
        database: "answers",
        params: buyersPlan("joined"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: ownShopCells(self(201), self(409, "STATE_CONFLICT")),
      },
      {
        name: "several pieces, where each may take three",
        database: "answers",
        params: buyersPlan("several"),
        request: quoting(3),
        cells: ownShopCells(self(201)),
      },
      {
        name: "more pieces than each may take",
        database: "answers",
        params: buyersPlan("several"),
        request: quoting(4),
        cells: ownShopCells(self(422, "INVALID_REQUEST")),
      },
      {
        // It says how many are left, one here, and nothing of who has the others (T24, T9).
        name: "more pieces than are left",
        database: "answers",
        params: buyersPlan("joined"),
        request: whilePaying(quoting(2)),
        cells: ownShopCells(self(409, "STOCK_CONFLICT"), self(409, "STATE_CONFLICT")),
      },
      {
        // B34, UX13: those in the plan who accepted its zone there, one who accepted another alone, and whoever isn't in
        // it, whom nothing tells that it's there (T7, T18).
        name: "from a Plan d'achat it answers",
        database: "answers",
        params: buyersPlan("shown"),
        request: quotingFrom("open"),
        cells: { ...ownShopCells(self(201)), "buyer.other": self(409, "ZONE_NOT_ACCEPTED") },
      },
      // Nothing of the plan they name is in what they read. Which plans say something of an offer, and to whom, is
      // ../requests/buying-plan-quotes.test.ts's.
      ...(["closing", "removed", "unknown"] as const).map((which): State => ({
        name: {
          closing: "from a Plan d'achat it doesn't answer",
          removed: "from one Mon Bro removed",
          unknown: "from one that isn't there",
        }[which],
        database: "answers",
        params: buyersPlan("shown"),
        request: quotingFrom(which),
        cells: ownShopCells(self(201)),
      })),
      {
        name: "one that shop cancelled",
        database: "answers",
        params: buyersPlan("ended"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: ownShopCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the first branch's, whose page isn't public",
        database: "answers",
        params: buyersPlan("first"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: joinerCells(NOT_FOUND_SELF),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyersPlan("unknown"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: joinerCells(NOT_FOUND_SELF),
      },
      {
        name: "past the account's 60 in 10 minutes",
        database: "answers",
        params: buyersPlan("shown"),
        request: async ({ world, role }) => {
          if (isPerson(role)) await planted(world).readLimit(role, 60, "campaign_places");
          return { headers: keyed(false).headers };
        },
        cells: joinerCells({ ...self(429, "RATE_LIMITED"), beforeLookup: true }),
      },
    ],
  },
  {
    // « Payer » (B17; T7, T9, T18, T32 to T34, T54): each one's own place and payment. Nobody reads
    // how many others are paying, but for how many pieces are left when that's fewer than they asked for (T24; ADR-095).
    operationId: "joinCampaign",
    states: [
      {
        name: "terms accepted at a price they weren't told",
        database: "answers",
        params: buyersPlan("shown"),
        request: async (context) => {
          // createCampaignQuote's last state left each account at the limit « Payer » shares.
          if (isPerson(context.role)) await planted(context.world).readLimit(context.role, 0, "campaign_places");
          return joining("shown", "untold")(context);
        },
        cells: ownShopCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: buyersPlan("shown"),
        request: joining("shown", "keyless"),
        cells: joinerCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "with a stranger's quote",
        database: "answers",
        params: buyersPlan("shown"),
        request: ({ world }) =>
          Promise.resolve({
            body: lostQuote(planted(world).campaigns.strangersQuote),
            headers: keyed(false).headers,
          }),
        cells: ownShopCells(self(409, "QUOTE_STALE")),
      },
      {
        name: "an old quote, where both buyers have a place",
        database: "answers",
        params: buyersPlan("joined"),
        request: () => Promise.resolve({ body: lostQuote(unknownId("cqt")), headers: keyed(false).headers }),
        cells: ownShopCells(self(409, "QUOTE_STALE"), self(202)),
      },
      {
        name: "as they were quoted",
        database: "answers",
        params: buyersPlan("joining"),
        request: joining("joining", "fresh"),
        cells: ownShopCells(self(202)),
      },
      {
        // The other buyer pays for two places already, here and in the one both have a place in: no third (FQ174).
        name: "as they were quoted for several pieces",
        database: "answers",
        params: buyersPlan("several"),
        request: whilePaying(joining("several", "fresh", 3)),
        cells: { ...ownShopCells(self(202)), "buyer.other": self(409, "PLACE_LIMIT") },
      },
      {
        name: "a third place, while two others wait for their money",
        database: "answers",
        params: buyersPlan("shown"),
        request: whilePaying(joining("shown", "fresh")),
        cells: ownShopCells(self(409, "PLACE_LIMIT")),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: buyersPlan("joining"),
        request: joining("joining", "replay"),
        cells: ownShopCells(self(202)),
      },
      {
        name: "the same key with another body",
        database: "answers",
        params: buyersPlan("joining"),
        request: joining("joining", "mismatch"),
        cells: ownShopCells(self(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "one that shop cancelled",
        database: "answers",
        params: buyersPlan("ended"),
        request: joining("ended", "fresh"),
        cells: ownShopCells(self(409, "STATE_CONFLICT")),
      },
      {
        name: "the first branch's, whose page isn't public",
        database: "answers",
        params: buyersPlan("first"),
        request: joining("first", "fresh"),
        cells: joinerCells(NOT_FOUND_SELF),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyersPlan("unknown"),
        request: () => Promise.resolve({ body: lostQuote(unknownId("cqt")), headers: keyed(false).headers }),
        cells: joinerCells(NOT_FOUND_SELF),
      },
      {
        name: "past the account's 60 in 10 minutes",
        database: "answers",
        params: buyersPlan("shown"),
        request: async ({ world, role }) => {
          if (isPerson(role)) await planted(world).readLimit(role, 60, "campaign_places");
          return { body: lostQuote(unknownId("cqt")), headers: keyed(false).headers };
        },
        cells: joinerCells({ ...self(429, "RATE_LIMITED"), beforeLookup: true }),
      },
    ],
  },
  {
    // The running plans a buyer has a place in (B04, B15; T9, T32), each with their own place alone.
    operationId: "listMyParticipations",
    states: [
      { name: "each caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
      {
        name: "after the one both buyers have a place in",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { cursor: planted(world).campaigns.joined } }),
        cells: joinerCells(self(422, "INVALID_REQUEST"), self(200)),
      },
      {
        name: "a cursor that names nothing",
        database: "answers",
        request: queried({ cursor: "nothing" }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Whether a shop may publish a Plan d'offre, and what a term may be (M13; spec §10.2, §18; FQ35; T7, T9, T20): for whoever
    // may publish there, its owner or a manager; its other staff FORBIDDEN; anyone else NOT_FOUND.
    operationId: "getBranchCampaignReadiness",
    states: [
      {
        name: "the first branch, its merchant not approved",
        database: "answers",
        params: leadAt("first"),
        cells: managerCells(ofBranch(200)),
      },
      {
        name: "the merchant's second branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        cells: shopCells({ "staff.owner": ofBranch(200), "staff.suspended_branch": ofBranch(200) }),
      },
      {
        name: "the competitor's",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A Plan d'offre's draft checked (M13; spec §10.1; FQ35, FQ141; T7, T9, T20, T65): the same people, for a product this
    // branch registered. Another shop's registration answers as one that never was; nothing is written.
    operationId: "previewBranchCampaign",
    states: [
      {
        name: "the first branch's product",
        database: "answers",
        params: leadAt("first"),
        request: campaignDraft((w) => w.registrations.first),
        cells: managerCells(ofBranch(200)),
      },
      {
        name: "the competitor's registration, asked for at the first branch",
        database: "answers",
        params: leadAt("first"),
        request: campaignDraft((w) => w.registrations.competitor),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "an unknown registration",
        database: "answers",
        params: leadAt("first"),
        request: campaignDraft(() => unknownId("bpr")),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the shop that's paid, with nothing wrong: what the plan will say",
        database: "answers",
        params: branchCasesAt("paid"),
        request: async ({ world }) => ({ body: rightDraft(await planted(world).unplanned()) }),
        cells: paidCells(ofBranch(200)),
      },
      {
        name: "a product one of its plans sells already (FQ175)",
        database: "answers",
        params: branchCasesAt("paid"),
        request: ({ world }) => Promise.resolve({ body: rightDraft(planted(world).campaigns.open.registration) }),
        cells: paidCells(ofBranch(200)),
      },
      {
        name: "the first branch's registration, asked for at the merchant's second branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.otherBranch }),
        request: campaignDraft((w) => w.registrations.first),
        cells: shopCells({
          "staff.owner": ofBranch(422, "INVALID_REQUEST"),
          "cashier.other_branch": FORBIDDEN_PRO,
        }),
      },
      {
        name: "the same, at the suspended branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.suspendedBranch }),
        request: campaignDraft((w) => w.registrations.first),
        cells: shopCells({
          "staff.owner": ofBranch(422, "INVALID_REQUEST"),
          "staff.suspended_branch": ofBranch(422, "INVALID_REQUEST"),
        }),
      },
      {
        name: "the competitor's product, at its own branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: campaignDraft((w) => w.registrations.competitor),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: () => ({ branch_id: unknownId("brn") }),
        request: campaignDraft((w) => w.registrations.first),
        cells: shopCells({}),
      },
    ],
  },
  {
    // A plan published (M13; spec §10, §18; FQ35; T7, T9, T20, T54, T65, T72): the people who may check a draft there, once
    // the shop lacks nothing. The first branch's merchant isn't approved, so theirs are refused before their terms are
    // read; the shop that's paid lacks nothing, and its owner alone publishes.
    operationId: "publishBranchCampaign",
    states: [
      {
        name: "the shop that's paid, the terms its owner read",
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("fresh"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("replay"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key with another hash",
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("mismatch"),
        cells: paidCells(ofBranch(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "terms its owner hasn't read",
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("unread"),
        cells: paidCells(ofBranch(409, "PREVIEW_STALE")),
      },
      {
        name: "a product one of its plans sells already (FQ175)",
        database: "answers",
        params: branchCasesAt("paid"),
        // Who is told what. That the rule itself refuses it is ../pro/campaigns.test.ts's: no hash is read for it here.
        request: campaignPublication("fresh", (w) => w.campaigns.open.registration),
        cells: paidCells(ofBranch(409, "PREVIEW_STALE")),
      },
      // To answer a Plan d'achat (M23; T7, T65): one that asks for something else, one that's in another city and one that
      // isn't there are missing alike, and nothing is published.
      ...(["open", "sought", "unknown"] as const).map((which): State => ({
        name: {
          open: "to answer a plan for another product",
          sought: "to answer one in another city",
          unknown: "to answer one that isn't there",
        }[which],
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("fresh", undefined, which),
        cells: paidCells({ ...ofBranch(404, "NOT_FOUND"), hides: "buying_plan_id" }),
      })),
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("keyless"),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a registration that isn't there",
        database: "answers",
        params: branchCasesAt("paid"),
        request: campaignPublication("fresh", () => unknownId("bpr")),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "that shop's product, at the first branch",
        database: "answers",
        params: leadAt("first"),
        request: campaignPublication("fresh"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the first branch's own product, its merchant not approved",
        database: "answers",
        params: leadAt("first"),
        request: campaignPublication("fresh", (w) => w.registrations.first),
        cells: managerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "the competitor's branch",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        request: campaignPublication("fresh"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "an unknown branch",
        database: "answers",
        params: branchCasesAt("unknown"),
        request: campaignPublication("fresh"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // The shop's plans on their line (M14, M18; T7, T9, T20): its owner, its managers and its finance. A cursor that names
    // none of the branch's says the same whether another branch has it or none.
    operationId: "listBranchCampaigns",
    states: [
      {
        name: "the first branch's",
        database: "answers",
        params: branchCasesAt("first"),
        cells: followerCells(ofBranch(200)),
      },
      {
        name: "after the competitor's plan",
        database: "answers",
        params: branchCasesAt("first"),
        request: ({ world }) => Promise.resolve({ query: { cursor: `r.${planted(world).campaigns.competitor}` } }),
        cells: followerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "after a plan that isn't there",
        database: "answers",
        params: branchCasesAt("first"),
        request: () => Promise.resolve({ query: { cursor: `r.${unknownId("pl")}` } }),
        cells: followerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the merchant's second branch's: none",
        database: "answers",
        params: branchCasesAt("second"),
        cells: shopCells({ "staff.owner": ofBranch(200), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the shop's that's paid",
        database: "answers",
        params: branchCasesAt("paid"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "the competitor's",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.competitorBranch }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      { name: "an unknown branch's", database: "answers", params: branchCasesAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // One plan, followed (M14; T7, T9, T10, T20): the same people, its numbers and its terms, and never a buyer.
    operationId: "getBranchCampaign",
    states: [
      {
        name: "the first branch's",
        database: "answers",
        params: planAt("first", "first"),
        cells: followerCells(ofBranch(200)),
      },
      {
        name: "one published at another address than the shop that's paid has now",
        database: "answers",
        params: planAt("paid", "moved"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      {
        name: "the competitor's, asked for at the first branch",
        database: "answers",
        params: planAt("first", "competitor"),
        cells: followerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: planAt("first", "unknown"),
        cells: followerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "the first branch's, asked for at the merchant's second",
        database: "answers",
        params: planAt("second", "first"),
        cells: shopCells({ "staff.owner": ofBranch(404, "NOT_FOUND"), "cashier.other_branch": FORBIDDEN_PRO }),
      },
      {
        name: "the competitor's, at its own branch",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.competitorBranch,
          campaign_id: planted(world).campaigns.competitor,
        }),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      { name: "at an unknown branch", database: "answers", params: planAt("unknown", "first"), cells: shopCells({}) },
      {
        name: "one of the first branch's its shop cancelled",
        database: "answers",
        params: planAt("first", "over"),
        cells: followerCells(ofBranch(200)),
      },
      {
        name: "one decided, of the shop that's paid",
        database: "answers",
        params: planAt("paid", "sold"),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      },
      ...(["stopped", "withdrawn"] as const).map((which) => ({
        name: `one of that shop's Mon Bro ${which === "stopped" ? "stopped" : "cancelled"}, and why`,
        database: "answers" as const,
        params: planAt("paid", which),
        cells: paidCells(ofBranch(200), ofBranch(200)),
      })),
    ],
  },
  {
    // « Confirmer cette adresse » (M14; FQ176; T7, T9, T18, T20): its branch's owner and managers, on a plan published at
    // another address than the branch has now. The answer is the plan's page, for its shop.
    operationId: "confirmCampaignAddress",
    states: [
      {
        name: "another address than the shop that's paid has now",
        database: "answers",
        params: planAt("paid", "moved"),
        request: planMoved("unread"),
        cells: paidCells(ofBranch(409, "PREVIEW_STALE")),
      },
      {
        name: "a plan published at the address that shop had before",
        database: "answers",
        params: planAt("paid", "moved"),
        request: planMoved("fresh"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: planAt("paid", "movedTwice"),
        request: planMoved("replay"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "one that's collected where its branch is",
        database: "answers",
        params: planAt("first", "first"),
        request: planMoved("fresh"),
        cells: managerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "one decided already, of the shop that's paid",
        database: "answers",
        params: planAt("paid", "sold"),
        request: planMoved("fresh"),
        cells: paidCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: planAt("first", "first"),
        request: planMoved("keyless"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the competitor's, asked for at the first branch",
        database: "answers",
        params: planAt("first", "competitor"),
        request: planMoved("fresh"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: planAt("first", "unknown"),
        request: planMoved("fresh"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "the competitor's, at its own branch",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.competitorBranch,
          campaign_id: planted(world).campaigns.competitor,
        }),
        request: planMoved("fresh"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "at an unknown branch",
        database: "answers",
        params: planAt("unknown", "first"),
        request: planMoved("fresh"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // « Annuler le plan » (M14; spec §12; T7, T9, T20, T36): its branch's owner and managers, while it runs. The answer
    // says what goes back, and never to whom.
    operationId: "cancelBranchCampaign",
    states: [
      {
        name: "a plan that runs, of the shop that's paid",
        database: "answers",
        params: planAt("paid", "leaving"),
        request: planCancelled("fresh"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: planAt("paid", "again"),
        request: planCancelled("replay"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "one of the first branch's, cancelled already",
        database: "answers",
        params: planAt("first", "over"),
        request: planCancelled("fresh"),
        cells: managerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "one decided already, of the shop that's paid",
        database: "answers",
        params: planAt("paid", "sold"),
        request: planCancelled("fresh"),
        cells: paidCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: planAt("first", "first"),
        request: planCancelled("keyless"),
        cells: managerCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the competitor's, asked for at the first branch",
        database: "answers",
        params: planAt("first", "competitor"),
        request: planCancelled("fresh"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: planAt("first", "unknown"),
        request: planCancelled("fresh"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "the competitor's, at its own branch",
        database: "answers",
        params: (world) => ({
          branch_id: planted(world).shops.competitorBranch,
          campaign_id: planted(world).campaigns.competitor,
        }),
        request: planCancelled("fresh"),
        cells: shopCells({ "seller.competing_branch": FORBIDDEN_PRO }),
      },
      {
        name: "at an unknown branch",
        database: "answers",
        params: planAt("unknown", "first"),
        request: planCancelled("fresh"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // « Bons plans » (B15, B04; FQ134; T7, T9, T10, T19): the zones' plans that run, for anyone alike, of the shops whose
    // page is public: never the first branch's or the competitor's here, nor one that has ended, nor why one takes nobody.
    operationId: "listCampaigns",
    states: [
      {
        name: "the world's zone, the shop that's paid's, the first branch's and the competitor's",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a page of one, after a public plan",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({
            query: { zone_id: world.ids.zone, limit: "1", cursor: planted(world).campaigns.shown },
          }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "the requests place's zone, which has none, and one that isn't there",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { zone_id: [planted(world).requests.zone, unknownId("zon")] } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "after a plan that isn't there",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone, cursor: unknownId("pl") } }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
      {
        name: "after the first branch's plan, which isn't there for anyone else",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { zone_id: world.ids.zone, cursor: planted(world).campaigns.first } }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // A plan's page (B16, W01; T7, T9, T10, T16): the same for anyone, its shop's staff and its competitors included, and
    // once it has ended too. A shop's whose page isn't public is missing, to its own staff too: they read it as theirs.
    operationId: "getCampaign",
    states: [
      {
        name: "the shop that's paid's",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.shown }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "one that shop cancelled",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.ended }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "one published at another address than that shop has now: both",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.moved }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "one decided, at its final price",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.sold }),
        cells: everyRole(everyone(200)),
      },
      ...(["stopped", "withdrawn"] as const).map((which) => ({
        name: `one Mon Bro ${which === "stopped" ? "stopped" : "cancelled"}, never why`,
        database: "answers" as const,
        params: buyersPlan(which),
        cells: everyRole(everyone(200)),
      })),
      {
        name: "the first branch's, whose page isn't public",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.first }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "the competitor's, whose page isn't public",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.competitor }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: () => ({ campaign_id: unknownId("pl") }),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      },
    ],
  },
  {
    // The same page for someone signed in to the app (B16; T18): and whether its shop is outside their own zones.
    operationId: "getMyCampaign",
    states: [
      {
        name: "the shop that's paid's",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.shown }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "the one both buyers have a place in, each reading their own",
        database: "answers",
        params: buyersPlan("joined"),
        request: placeStill("joined", "confirmed"),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "one that shop cancelled, where the owning buyer had paid",
        database: "answers",
        params: buyersPlan("ended"),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "one decided, where the owning buyer counted and the other's money never came",
        database: "answers",
        params: buyersPlan("sold"),
        request: placeStill("sold", "counted"),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      ...(["stopped", "withdrawn"] as const).map((which) => ({
        name: `one Mon Bro ${which === "stopped" ? "stopped" : "cancelled, where the owning buyer had paid"}, never why`,
        database: "answers" as const,
        params: buyersPlan(which),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      })),
      {
        name: "one whose shop has moved since and said so",
        database: "answers",
        params: buyersPlan("resettled"),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "the first branch's, whose page isn't public",
        database: "answers",
        params: (world) => ({ campaign_id: planted(world).campaigns.first }),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: () => ({ campaign_id: unknownId("pl") }),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // A Plan d'achat's page (B33, W04; T7, T9, T12): the same for anyone, its creator and its members included, once it
    // has ended too, its creator's name then gone after seven days. One Mon Bro removed is missing, to all.
    operationId: "getBuyingPlan",
    states: [
      ...(["open", "closed", "forgotten", "quiet"] as const).map((which) => ({
        name: BUYING_READ[which],
        database: "answers" as const,
        params: buyingPlan(which),
        cells: everyRole(everyone(200)),
      })),
      ...(["removed", "unknown"] as const).map((which) => ({
        name: which === "removed" ? "one Mon Bro removed" : "one that isn't there",
        database: "answers" as const,
        params: buyingPlan(which),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      })),
    ],
  },
  {
    // The open plans of some zones (B15, B32; T9, T17, T19, T66): the same for everyone, those who are in one included.
    operationId: "listBuyingPlans",
    states: [
      {
        name: "the plans' two zones",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: [...planted(world).buyingPlans.zones] } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "those for their product, one a page",
        database: "answers",
        request: ({ world }) => {
          const { zones, wanted } = planted(world).buyingPlans;
          return Promise.resolve({ query: { zone_id: [...zones], entry_id: wanted, limit: "1" } });
        },
        cells: everyRole(everyone(200)),
      },
      {
        name: "a zone where they're switched off, and one that isn't there",
        database: "answers",
        request: ({ world }) =>
          Promise.resolve({ query: { zone_id: [planted(world).buyingPlans.quietZone, unknownId("zon")] } }),
        cells: everyRole(everyone(200)),
      },
      {
        name: "a cursor that names no place",
        database: "answers",
        request: ({ world }) => Promise.resolve({ query: { zone_id: world.ids.zone, cursor: "nothing" } }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The offers that answer a Plan d'achat (B33, B34, W04; spec §8; ADR-111; T9, T73): the same for everyone, each as
    // « Bons plans » shows it, once the plan has ended too; of one Mon Bro removed, missing to all.
    operationId: "listBuyingPlanProposals",
    states: [
      ...(["open", "closed", "forgotten", "quiet"] as const).map((which) => ({
        name: BUYING_READ[which],
        database: "answers" as const,
        params: buyingPlan(which),
        cells: everyRole(everyone(200)),
      })),
      ...(["removed", "unknown"] as const).map((which) => ({
        name: which === "removed" ? "one Mon Bro removed" : "one that isn't there",
        database: "answers" as const,
        params: buyingPlan(which),
        cells: everyRole(everyone(404, "NOT_FOUND")),
      })),
      {
        name: "a cursor that names no place",
        database: "answers",
        params: buyingPlan("open"),
        request: queried({ cursor: "nothing" }),
        cells: everyRole(everyone(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The same offers for someone signed in to the app (B33, B34; T9, T18), with what's their own of each.
    operationId: "listMyBuyingPlanProposals",
    states: [
      ...(["open", "closed"] as const).map((which) => ({
        name: BUYING_READ[which],
        database: "answers" as const,
        params: buyingPlan(which),
        cells: buyingCells(self(200)),
      })),
      {
        name: "one Mon Bro removed, for whoever is in it alone",
        database: "answers",
        params: buyingPlan("removed"),
        cells: buyingCells(NOT_FOUND_SELF, self(200), self(200)),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        cells: buyingCells(NOT_FOUND_SELF),
      },
      {
        name: "a cursor that names no place",
        database: "answers",
        params: buyingPlan("open"),
        request: queried({ cursor: "nothing" }),
        cells: buyingCells(self(422, "INVALID_REQUEST")),
      },
    ],
  },
  {
    // The Plans d'achat a shop could answer (M23; spec §8; T7, T20, T65): whoever answers requests or publishes offers
    // there, and the ones the predicate admits the branch to alone; each catalog seller role's branch lacks one of its
    // terms, and lists none.
    operationId: "listBranchBuyingPlans",
    states: [
      {
        name: "the shop's that sells what they ask for",
        database: "answers",
        params: branchCasesAt("paid"),
        cells: paidCells(ofBranch(200)),
      },
      {
        name: "the same, one a page",
        database: "answers",
        params: branchCasesAt("paid"),
        request: queried({ limit: "1" }),
        cells: paidCells(ofBranch(200)),
      },
      {
        name: "the requests place's: the one sought there",
        database: "answers",
        params: leadAt("place"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "the rival's, its plans not permitted: none",
        database: "answers",
        params: leadAt("rival"),
        cells: shopCells({ "seller.competing_branch": ofBranch(200) }),
      },
      {
        name: "the first branch's, its merchant not approved: none",
        database: "answers",
        params: branchCasesAt("first"),
        cells: proposerCells(ofBranch(200)),
      },
      ...CATALOG_SELLERS.map((role): State => ({
        name: `${role}'s branch: none`,
        database: "answers",
        params: (world) => ({ branch_id: planted(world).requests.sellers[role] }),
        cells: shopCells({ [role]: ofBranch(200) }),
      })),
      {
        name: "a cursor that names no place",
        database: "answers",
        params: branchCasesAt("paid"),
        request: queried({ cursor: "nothing" }),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      { name: "an unknown branch's", database: "answers", params: branchCasesAt("unknown"), cells: shopCells({}) },
    ],
  },
  {
    // One of them (M23; T7, T10, T12, T65): any the predicate doesn't admit the branch to is missing, as one that isn't
    // there.
    operationId: "getBranchBuyingPlan",
    states: [
      {
        name: "one its shop answered",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "open"),
        cells: paidCells(ofBranch(200)),
      },
      ...(["closed", "forgotten", "removed", "quiet", "sought", "unknown"] as const).map((which): State => ({
        name: { ...BUYING_READ, removed: "one Mon Bro removed", sought: "one in another city", unknown: "no plan" }[
          which
        ],
        database: "answers",
        params: wantedAt(PAID_BRANCH, which),
        cells: paidCells(ofBranch(404, "NOT_FOUND")),
      })),
      {
        name: "the one sought in the requests place's zone, at its branch",
        database: "answers",
        params: wantedAt(PLACE_BRANCH, "sought"),
        cells: shopCells({ "seller.eligible_branch": ofBranch(200) }),
      },
      {
        name: "the same, at the rival's",
        database: "answers",
        params: wantedAt((w) => w.requests.rival, "sought"),
        cells: shopCells({ "seller.competing_branch": ofBranch(404, "NOT_FOUND") }),
      },
      {
        name: "one open in its zone, at the first branch, its merchant not approved",
        database: "answers",
        params: wantedAt(FIRST_BRANCH, "open"),
        cells: proposerCells(ofBranch(404, "NOT_FOUND")),
      },
      ...CATALOG_SELLERS.map((role): State => ({
        name: `the one sought there, at ${role}'s branch`,
        database: "answers",
        params: wantedAt((w) => w.requests.sellers[role], "sought"),
        cells: shopCells({ [role]: ofBranch(404, "NOT_FOUND") }),
      })),
      {
        name: "at an unknown branch",
        database: "answers",
        params: wantedAt(() => unknownId("brn"), "open"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // « Répondre avec ce plan » (M23; spec §8; FQ185; T7, T20, T54, T65): by whoever publishes offers there, with an offer
    // of that address's own; what the predicate doesn't admit it to is missing.
    operationId: "proposeBranchCampaign",
    states: [
      {
        name: "the shop that's paid, with the offer it runs",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "asking"),
        request: proposes("asking"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key and body again",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "askingTwice"),
        request: proposes("askingTwice", "shown", "replay"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "the same key with another offer",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "askingOther"),
        request: proposes("askingOther", "unknown", "mismatch"),
        cells: paidCells(ofBranch(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "one it answered already",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "open"),
        request: proposes("open"),
        cells: paidCells(ofBranch(409, "STATE_CONFLICT")),
      },
      ...(["competitor", "unknown"] as const).map((which): State => ({
        name: which === "unknown" ? "an offer that isn't there" : "the competitor's offer",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "asking"),
        request: proposes("asking", which),
        cells: paidCells({ ...ofBranch(404, "NOT_FOUND"), hides: "campaign_id" }),
      })),
      ...(["closed", "removed", "sought", "unknown"] as const).map((which): State => ({
        name: {
          closed: "one that closed",
          removed: "one Mon Bro removed",
          sought: "one in another city",
          unknown: "none",
        }[which],
        database: "answers",
        params: wantedAt(PAID_BRANCH, which),
        request: proposes(which),
        cells: paidCells(ofBranch(404, "NOT_FOUND")),
      })),
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: wantedAt(PAID_BRANCH, "leaving"),
        request: proposes("leaving", "shown", "keyless"),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "the first branch's own offer, its merchant not approved",
        database: "answers",
        params: wantedAt(FIRST_BRANCH, "leaving"),
        request: proposes("leaving", "first"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "the requests place's, whose sales clerk may not answer",
        database: "answers",
        params: wantedAt(PLACE_BRANCH, "sought"),
        request: proposes("sought"),
        cells: shopCells({ "seller.eligible_branch": FORBIDDEN_PRO }),
      },
      {
        name: "at an unknown branch",
        database: "answers",
        params: wantedAt(() => unknownId("brn"), "leaving"),
        request: proposes("leaving"),
        cells: shopCells({}),
      },
    ],
  },
  {
    // « Mon plan » and « Plan rejoint » (B15, Accueil; T12), one Mon Bro removed among them: nobody else reads it there.
    operationId: "listMyBuyingPlans",
    states: [
      { name: "each caller's own", database: "answers", cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED) },
      {
        name: "one a page",
        database: "answers",
        request: queried({ limit: "1" }),
        cells: byKind(UNAUTHENTICATED, self(200), UNAUTHENTICATED),
      },
      {
        name: "a cursor that names no place",
        database: "answers",
        request: queried({ cursor: "open.nothing" }),
        cells: byKind(UNAUTHENTICATED, self(422, "INVALID_REQUEST"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // The same page for someone signed in to the app (B33; T12), with what they are in it and their own zones.
    operationId: "getMyBuyingPlan",
    states: [
      ...(["open", "closed", "forgotten", "quiet"] as const).map((which) => ({
        name: BUYING_READ[which],
        database: "answers" as const,
        params: buyingPlan(which),
        cells: buyingCells(self(200)),
      })),
      {
        name: "one Mon Bro removed, for whoever is in it alone",
        database: "answers",
        params: buyingPlan("removed"),
        cells: buyingCells(NOT_FOUND_SELF, self(200), self(200)),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        cells: buyingCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // « Publier le plan » (B32; T12, T18, T54): in the buyer's own city, which the two buyers alone chose here.
    operationId: "createBuyingPlan",
    states: [
      {
        name: "a product in the zones they can collect in",
        database: "answers",
        request: startsPlan(0),
        cells: startersCells(self(201)),
      },
      {
        name: "the same product again: their own plan for it, by its id",
        database: "answers",
        request: startsPlan(0),
        cells: startersCells(self(409, "BUYING_PLAN_LIMIT")),
      },
      {
        name: "the same key and body again",
        database: "answers",
        request: startsPlan(1, "replay"),
        cells: startersCells(self(201)),
      },
      {
        name: "the same key with another body",
        database: "answers",
        request: startsPlan(2, "mismatch"),
        cells: startersCells(self(409, "IDEMPOTENCY_MISMATCH")),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        request: startsPlan(0, "keyless"),
        cells: buyingCells(self(422, "INVALID_REQUEST")),
      },
      {
        name: "a product that isn't there",
        database: "answers",
        request: startsPlan("unknown"),
        cells: buyingCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // « Rejoindre le plan » and « Modifier » (B33; P01, P04; T7, T12, T18, T29): their own zones, and how many they are.
    operationId: "setBuyingPlanMembership",
    states: [
      {
        name: "one that's open, which its creator is in for good",
        database: "answers",
        params: buyingPlan("leaving"),
        request: membership("leaving", "one", undefined, 0),
        cells: buyingCells(self(200), self(409, "STATE_CONFLICT")),
      },
      {
        name: "with more zones, from an older page",
        database: "answers",
        params: buyingPlan("leaving"),
        request: membership("leaving", "both", 99),
        cells: buyingCells(self(409, "VERSION_CONFLICT"), self(409, "STATE_CONFLICT")),
      },
      {
        name: "with a zone that isn't the plan's",
        database: "answers",
        params: buyingPlan("leaving"),
        request: membership("leaving", "elsewhere"),
        cells: buyingCells(self(422, "INVALID_REQUEST"), self(409, "STATE_CONFLICT")),
      },
      {
        name: "one its creator closed, whose members may still change their zones",
        database: "answers",
        params: buyingPlan("closed"),
        request: membership("closed", "both"),
        cells: buyingCells(self(409, "STATE_CONFLICT"), self(409, "STATE_CONFLICT"), self(200)),
      },
      {
        name: "one where they're switched off, which takes nobody new",
        database: "answers",
        params: buyingPlan("quiet"),
        request: membership("quiet", "theirs"),
        cells: buyingCells(self(409, "STATE_CONFLICT"), self(409, "STATE_CONFLICT"), self(200)),
      },
      {
        name: "one Mon Bro removed",
        database: "answers",
        params: buyingPlan("removed"),
        request: membership("removed", "both"),
        cells: buyingCells(NOT_FOUND_SELF, self(409, "STATE_CONFLICT"), self(409, "STATE_CONFLICT")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        request: membership("unknown", "one"),
        cells: buyingCells(NOT_FOUND_SELF),
      },
      {
        name: "past the account's 60 in 10 minutes",
        database: "answers",
        params: buyingPlan("leaving"),
        request: membership("leaving", "one", undefined, 60),
        cells: buyingCells({ ...self(429, "RATE_LIMITED"), beforeLookup: true }),
      },
    ],
  },
  {
    // « Signaler » (B33; spec §19; FQ186; T7, T12, T46, T54): anyone's but its creator's; the answer is the caller's own
    // report, and the plan says nothing of it to anyone.
    operationId: "reportBuyingPlan",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: buyingPlan("leaving"),
        request: reportsPlan("leaving", "keyless"),
        cells: buyingCells(self(422, "INVALID_REQUEST"), self(403, "FORBIDDEN")),
      },
      {
        name: "one that's open",
        database: "answers",
        params: buyingPlan("leaving"),
        request: reportsPlan("leaving"),
        cells: buyingCells(self(201), self(403, "FORBIDDEN")),
      },
      {
        name: "the same key again",
        database: "answers",
        params: buyingPlan("leaving"),
        request: reportsPlan("leaving", "replay"),
        cells: buyingCells(self(201), self(403, "FORBIDDEN")),
      },
      {
        name: "one that ended, which Studio had decided to keep",
        database: "answers",
        params: buyingPlan("closed"),
        request: reportsPlan("closed"),
        cells: buyingCells(self(201), self(403, "FORBIDDEN")),
      },
      {
        name: "one Mon Bro removed",
        database: "answers",
        params: buyingPlan("removed"),
        request: reportsPlan("removed"),
        cells: {
          ...buyingCells(NOT_FOUND_SELF, self(403, "FORBIDDEN"), self(409, "STATE_CONFLICT")),
        },
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        request: reportsPlan("unknown"),
        cells: buyingCells(NOT_FOUND_SELF),
      },
      {
        name: "past the account's 20 in 10 minutes",
        database: "answers",
        params: buyingPlan("leaving"),
        request: reportsPlan("leaving", "fresh", 20),
        cells: buyingCells({ ...self(429, "RATE_LIMITED"), beforeLookup: true }),
      },
    ],
  },
  {
    // « Quitter le plan » (B33; P04; T7, T54): nothing is said, and again changes nothing.
    operationId: "leaveBuyingPlan",
    states: [
      {
        name: "one that's open, which its creator never leaves",
        database: "answers",
        params: buyingPlan("leaving"),
        request: membership("leaving", undefined, undefined, 0),
        cells: buyingCells(self(204), self(409, "STATE_CONFLICT")),
      },
      {
        name: "from an older page, by whoever is in it still",
        database: "answers",
        params: buyingPlan("open"),
        request: membership("open", undefined, 99),
        cells: {
          ...buyingCells(self(204), self(409, "STATE_CONFLICT"), self(409, "VERSION_CONFLICT")),
          "buyer.other": self(409, "VERSION_CONFLICT"),
        },
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        request: membership("unknown"),
        cells: buyingCells(NOT_FOUND_SELF),
      },
      {
        name: "one Mon Bro removed, for whoever is in it alone",
        database: "answers",
        params: buyingPlan("removed"),
        request: membership("removed"),
        cells: buyingCells(NOT_FOUND_SELF, self(409, "STATE_CONFLICT"), self(204)),
      },
      {
        name: "past the account's 60 in 10 minutes",
        database: "answers",
        params: buyingPlan("leaving"),
        request: membership("leaving", undefined, undefined, 60),
        cells: buyingCells({ ...self(429, "RATE_LIMITED"), beforeLookup: true }),
      },
    ],
  },
  {
    // « Fermer le plan » (B33; P06; T7, T54): its creator's alone, which everyone who reads the plan may be told.
    operationId: "closeBuyingPlan",
    states: [
      {
        name: "one that's open",
        database: "answers",
        params: buyingPlan("closing"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: buyingCells(self(403, "FORBIDDEN"), self(201)),
      },
      {
        name: "the same key again",
        database: "answers",
        params: buyingPlan("closingTwice"),
        request: async ({ world, role, credentials, inject }) => {
          const { headers } = keyed(false);
          if (role === "plan.creator") {
            const first = await inject({
              method: "POST",
              url: `/v1/buying-plans/${planted(world).buyingPlans.closingTwice}/closure`,
              headers: { authorization: `Bearer ${credentials?.access ?? ""}`, ...headers },
            });
            if (first.statusCode !== 201) throw new Error(`privacy: the first closure answered ${first.body}`);
          }
          return { headers };
        },
        cells: buyingCells(self(403, "FORBIDDEN"), self(201)),
      },
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: buyingPlan("open"),
        cells: buyingCells(self(403, "FORBIDDEN"), self(422, "INVALID_REQUEST")),
      },
      {
        name: "one that had ended",
        database: "answers",
        params: buyingPlan("forgotten"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: buyingCells(self(403, "FORBIDDEN"), self(409, "STATE_CONFLICT")),
      },
      {
        name: "one Mon Bro removed",
        database: "answers",
        params: buyingPlan("removed"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        // Its member left it, in the row before: for them too it isn't there.
        cells: buyingCells(NOT_FOUND_SELF, self(409, "STATE_CONFLICT")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: buyingPlan("unknown"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: buyingCells(NOT_FOUND_SELF),
      },
    ],
  },
  {
    // « Annuler ma participation » (B20; F06; T7, T9, T39, T54), for its buyer alone. Last: each of the two leaves.
    operationId: "cancelParticipation",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: placeAt("buyer.owner"),
        cells: placeCells("buyer.owner", self(422, "INVALID_REQUEST")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: () => ({ participation_id: unknownId("par") }),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: byKind(UNAUTHENTICATED, NOT_FOUND_SELF, UNAUTHENTICATED),
      },
      {
        name: "in a plan its shop cancelled",
        database: "answers",
        params: placeAt("cancelled"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: placeCells("buyer.owner", self(409, "STATE_CONFLICT")),
      },
      {
        name: "that counted in a plan since decided",
        database: "answers",
        params: placeAt("counted"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: placeCells("buyer.owner", self(409, "STATE_CONFLICT")),
      },
      {
        name: "paid by the owning buyer",
        database: "answers",
        params: placeAt("buyer.owner"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: placeCells("buyer.owner", self(201)),
      },
      {
        name: "being paid by the other buyer",
        database: "answers",
        params: placeAt("buyer.other"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: placeCells("buyer.other", self(201)),
      },
      {
        name: "the owning buyer's, who left",
        database: "answers",
        params: placeAt("buyer.owner"),
        request: () => Promise.resolve({ headers: keyed(false).headers }),
        cells: placeCells("buyer.owner", self(409, "STATE_CONFLICT")),
      },
    ],
  },
  {
    // « Je ne peux pas fournir » (M16; FQ140; T7, T9, T20, T36, T39, T54): whoever may publish its branch's plans, on a
    // purchase a plan made. After every read of that purchase: it ends here. The reason goes to nobody.
    operationId: "reportPurchaseNotSupplied",
    states: [
      {
        name: "no Idempotency-Key",
        database: "answers",
        params: collectedAt,
        request: notSupplied("keyless"),
        cells: paidCells(ofBranch(422, "INVALID_REQUEST")),
      },
      {
        name: "a purchase no plan made",
        database: "answers",
        params: counterAt("counter"),
        request: notSupplied("fresh"),
        cells: managerCells(ofBranch(409, "STATE_CONFLICT")),
      },
      {
        name: "one that isn't there",
        database: "answers",
        params: (world) => ({ branch_id: planted(world).shops.branch, purchase_id: unknownId("pur") }),
        request: notSupplied("fresh"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "one a plan of another shop made, asked for at the first branch",
        database: "answers",
        params: (world) => ({ ...collectedAt(world), branch_id: planted(world).shops.branch }),
        request: notSupplied("fresh"),
        cells: managerCells(ofBranch(404, "NOT_FOUND")),
      },
      {
        name: "one its plan made, the same key again",
        database: "answers",
        params: collectedAt,
        request: notSupplied("replay"),
        cells: paidCells(ofBranch(201)),
      },
      {
        name: "that one, which has ended",
        database: "answers",
        params: collectedAt,
        request: notSupplied("fresh"),
        cells: paidCells(ofBranch(409, "STATE_CONFLICT")),
      },
    ],
  },
];
