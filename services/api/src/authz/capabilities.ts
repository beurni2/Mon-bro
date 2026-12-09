// What each staff role lets its holder do at a branch (spec §18; the contract's Capability; T20):
// the authorization module resolves it from the roles the actor's active grants give there
// (./decide.ts `rolesAt`), never from what the phone says. docs/plans/stage-1-merchants.md, "Roles
// and capabilities"; a manager's are FQ35's default.
import type { StaffRole } from "./actor.ts";

export type Capability =
  | "answer_requests"
  | "confirm_prices"
  | "publish_offers"
  | "adjust_stock"
  | "confirm_pickups"
  | "view_settlements"
  | "manage_branches"
  | "manage_staff";

/** Every capability, in the contract's order. */
export const CAPABILITIES: readonly Capability[] = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
  "confirm_pickups",
  "view_settlements",
  "manage_branches",
  "manage_staff",
];

export const CAPABILITIES_BY_ROLE: Readonly<Record<StaffRole, readonly Capability[]>> = {
  owner: CAPABILITIES,
  // FQ35's default: the sales clerk's tasks, the stock, Plans d'offre and the branch's details.
  manager: ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
  sales_clerk: ["answer_requests", "confirm_prices"],
  cashier: ["confirm_pickups"],
  finance: ["view_settlements"],
};

/** The capabilities `roles` give together, in the contract's order. */
export function capabilitiesOf(roles: Iterable<StaffRole>): Capability[] {
  const held = new Set<Capability>();
  for (const role of roles) for (const capability of CAPABILITIES_BY_ROLE[role]) held.add(capability);
  return CAPABILITIES.filter((capability) => held.has(capability));
}
