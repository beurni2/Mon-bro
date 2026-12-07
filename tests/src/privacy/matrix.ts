// The privacy matrix (docs/TECH-DESIGN.md section 9; T6, T7, T9; docs/plans/stage-0-schema.md):
// every route the API registers, as every role, in every state its object has, with the answer each
// cell expects. matrix.test.ts fails on a registered route with no row, on a row for a route that
// isn't registered, and on a row whose cells aren't exactly the roles the world can make now.
import { randomBytes } from "node:crypto";
import type { ErrorCodeName } from "@monbro/contracts";
import type { LightMyRequestResponse } from "fastify";
import type { ScannerAudience } from "./scanner.ts";
import { askCode, hidden, planted, studioToken } from "./steps.ts";
import { nameSentinel, type Credentials, type Sentinel, type World } from "./world.ts";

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
  "plan.creator": "Stage 7 (Plans d'achat)",
  "plan.member": "Stage 7 (Plans d'achat)",
  "plan.non_member": "Stage 7 (Plans d'achat)",
  "seller.eligible_branch": "Stage 1 (branches and staff grants)",
  "seller.competing_branch": "Stage 1 (branches and staff grants)",
  "cashier.branch": "Stage 1 (branches and staff grants)",
  "cashier.other_branch": "Stage 1 (branches and staff grants)",
  "staff.manager": "Stage 1 (branches and staff grants)",
  "staff.owner": "Stage 1 (branches and staff grants)",
  "staff.finance": "Stage 1 (branches and staff grants)",
  "staff.revoked": "Stage 1 (branches and staff grants)",
  "staff.suspended_branch": "Stage 1 (branches and staff grants)",
} as const satisfies Partial<Record<Role, string>>;

export type ActiveRole = Exclude<Role, keyof typeof PENDING>;
export const ACTIVE_ROLES = ROLES.filter((role): role is ActiveRole => !(role in PENDING));

/** What a cell expects: the status, the error's code if it's one, and who the answer is for (T9). */
export interface Cell {
  readonly status: number;
  readonly code?: ErrorCodeName;
  readonly audience: ScannerAudience;
}

/** A request a cell's step sends before the cell's own: always to a route of the contract's. */
export interface StepRequest {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: `/v1/${string}`;
  readonly payload?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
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

/** The cells of an operation that needs a session: the guest, the buyers' app sessions, and Studio's sessions. */
export function byKind(guest: Cell, buyers: Cell, studio: Cell): Record<ActiveRole, Cell> {
  return {
    guest,
    "buyer.owner": buyers,
    "buyer.other": buyers,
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

/** A change to the role's own profile, with `If-Match` from `version` (the current one, for a buyer). */
function profileChange(
  body: (role: ActiveRole) => { body: Record<string, unknown>; sentinels: Sentinel[] },
  version: (current: number) => string | undefined,
) {
  return async ({ world, role }: CellContext): Promise<Prepared> => {
    const w = planted(world);
    const current = role === "buyer.owner" || role === "buyer.other" ? await w.version(role) : 1;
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
  const name = nameSentinel(`the name ${role} sets`, [role]);
  return { body: { display_name: name.name }, sentinels: [name] };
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
        name: "an interest category, none existing before Stage 1",
        database: "answers",
        request: profileChange(
          () => ({ body: { interest_category_ids: ["cat_riz"] }, sentinels: [] }),
          (current) => `"${String(current)}"`,
        ),
        cells: byKind(UNAUTHENTICATED, self(404, "NOT_FOUND"), UNAUTHENTICATED),
      },
    ],
  },
  {
    // Studio's: FORBIDDEN to the app's sessions, before anything is looked up; each Studio role the
    // operation names gets the overview.
    operationId: "getStudioOverview",
    states: [
      {
        name: "the overview",
        database: "answers",
        cells: byKind(
          UNAUTHENTICATED,
          { status: 403, code: "FORBIDDEN", audience: "studio" },
          { status: 200, audience: "studio" },
        ),
      },
    ],
  },
];
