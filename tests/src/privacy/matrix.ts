// The privacy matrix (docs/TECH-DESIGN.md section 9; T6, T7, T9; docs/plans/stage-0-schema.md):
// every route the API registers, as every role, in every state its object has, with the answer each
// cell expects. matrix.test.ts fails on a registered route with no row, on a row for a route that
// isn't registered, and on a row whose cells aren't exactly the roles the world can make now.
import type { ErrorCodeName } from "@monbro/contracts";
import type { ScannerAudience } from "./scanner.ts";
import type { World } from "./world.ts";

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
  "studio.support": "Stage 0, slice 6 (api/st0-identity: Studio's staff and second factor)",
  "studio.finance": "Stage 0, slice 6 (api/st0-identity: Studio's staff and second factor)",
  "studio.admin": "Stage 0, slice 6 (api/st0-identity: Studio's staff and second factor)",
} as const satisfies Partial<Record<Role, string>>;

export type ActiveRole = Exclude<Role, keyof typeof PENDING>;
export const ACTIVE_ROLES = ROLES.filter((role): role is ActiveRole => !(role in PENDING));

/** What a cell expects: the status, the error's code if it's one, and who the answer is for (T9). */
export interface Cell {
  readonly status: number;
  readonly code?: ErrorCodeName;
  readonly audience: ScannerAudience;
}

export interface State {
  readonly name: string;
  /** Whether the API's database answers in this state. */
  readonly database: "answers" | "unreachable";
  /** The path's ids for this state's object, from the world. */
  readonly params?: (world: World) => Readonly<Record<string, string>>;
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
];
