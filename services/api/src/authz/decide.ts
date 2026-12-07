// The authorization module (T6, T7, T20; spec §18, §32; docs/TECH-DESIGN.md section 6): the one
// place that answers "may this actor do this to this object, now". Every route, job, match,
// notification, search, public page and share card asks it; no handler re-implements a check.
//
// Its answers follow T7: UNAUTHENTICATED without the session the action needs; FORBIDDEN only for an
// action on an object the actor can already see; NOT_FOUND for everything else, the same answer as
// for a missing object, so it says nothing about what's hidden.
//
// The object's facts (its owner, its merchant, its branch) come from the database, read by the
// caller for the object the request names; never from the request itself. The actor's grants come
// from the database too (./actor.ts). The rules here are the contract's own
// (packages/contracts/src/operations/), each named with its operations. Answering requests,
// confirming prices, publishing a Plan d'offre, confirming a pickup and reading settlements come with
// the stages that build them (docs/plans/stage-0-schema.md).

import type { Actor, StaffGrant, StaffRole, StudioRole } from "./actor.ts";

export type Refusal = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND";
export type Decision = { readonly allowed: true } | { readonly allowed: false; readonly refusal: Refusal };

/** What the actor asks to do, with the object's facts as the database has them. */
export type Request =
  /** A Studio operation, with the roles its contract declaration names (`studioRoles`; spec §32). */
  | { readonly action: "studio.call"; readonly roles: readonly StudioRole[] }
  /** The caller's own account: getMe, updateMe, replaceMyZones. */
  | { readonly action: "account.own"; readonly ownerId: string }
  /** The merchant's full record (getMerchant): its owner; its other staff see only its name elsewhere. */
  | { readonly action: "merchant.read"; readonly merchantId: string }
  /** The merchant's owner's changes: updateMerchant, submitVerification, createBranch. */
  | { readonly action: "merchant.manage"; readonly merchantId: string }
  /** The merchant's staff grants (listStaffGrants, inviteStaff, revokeStaffGrant): only its owner sees them. */
  | { readonly action: "staff.manage"; readonly merchantId: string }
  /** A branch (getBranch, listBranchStock, listStockMovements): the owner and that branch's own staff. */
  | { readonly action: "branch.read"; readonly merchantId: string; readonly branchId: string }
  /** A branch's details and its stock (updateBranch, recordStockMovement): the owner or a manager there. */
  | { readonly action: "branch.manage"; readonly merchantId: string; readonly branchId: string };

const ALLOW: Decision = Object.freeze({ allowed: true });
const refuse = (refusal: Refusal): Decision => Object.freeze({ allowed: false, refusal });

/** A grant counts from its start until it ends or is revoked, whichever comes first (spec §26). */
export function isActive(grant: StaffGrant, now: bigint): boolean {
  if (now < grant.startsAt) return false;
  if (grant.endsAt !== null && now >= grant.endsAt) return false;
  if (grant.revokedAt !== null && now >= grant.revokedAt) return false;
  return true;
}

/**
 * The roles the actor holds at a merchant's branch, from its active grants alone (T20): the owner's
 * grant covers every branch of its merchant; any other grant, only its own branch.
 */
export function rolesAt(
  grants: readonly StaffGrant[],
  merchantId: string,
  branchId: string,
  now: bigint,
): Set<StaffRole> {
  const roles = new Set<StaffRole>();
  for (const grant of grants) {
    if (grant.merchantId !== merchantId || !isActive(grant, now)) continue;
    const owner = grant.roles.includes("owner");
    if (grant.branchId === branchId || (owner && grant.branchId === null)) {
      for (const role of grant.roles) roles.add(role);
    }
  }
  return roles;
}

/** True when the actor holds an active grant anywhere at the merchant. */
function worksAt(grants: readonly StaffGrant[], merchantId: string, now: bigint): boolean {
  return grants.some((grant) => grant.merchantId === merchantId && isActive(grant, now));
}

/** True when the actor holds the owner's active grant at the merchant. */
function owns(grants: readonly StaffGrant[], merchantId: string, now: bigint): boolean {
  return grants.some(
    (grant) =>
      grant.merchantId === merchantId &&
      grant.roles.includes("owner") &&
      grant.branchId === null &&
      isActive(grant, now),
  );
}

/**
 * The decision for `actor` on `request` at the server's time `now` (epoch microseconds, from the
 * time module: T1). Pure: the caller gives the facts and acts on the answer.
 */
export function decide(actor: Actor, request: Request, now: bigint): Decision {
  if (actor.kind === "guest") return refuse("UNAUTHENTICATED");

  if (request.action === "studio.call") {
    // Studio's operations: FORBIDDEN, before anything is looked up, to anyone without a Studio
    // session whose second factor is verified and who holds one of the roles the operation names.
    if (actor.kind !== "studio" || !actor.secondFactorVerified) return refuse("FORBIDDEN");
    return actor.roles.some((role) => request.roles.includes(role)) ? ALLOW : refuse("FORBIDDEN");
  }
  // Everything else is the app's, for an account signed in to it: a Studio session isn't one.
  if (actor.kind !== "person") return refuse("UNAUTHENTICATED");

  switch (request.action) {
    case "account.own":
      return actor.userId === request.ownerId ? ALLOW : refuse("NOT_FOUND");
    case "merchant.read":
    case "merchant.manage":
      if (owns(actor.grants, request.merchantId, now)) return ALLOW;
      // The merchant's other staff can see it (its name, in Espace Pro), so the action is refused;
      // to anyone else it doesn't exist (T7).
      return worksAt(actor.grants, request.merchantId, now) ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
    case "staff.manage":
      return owns(actor.grants, request.merchantId, now) ? ALLOW : refuse("NOT_FOUND");
    case "branch.read":
      return rolesAt(actor.grants, request.merchantId, request.branchId, now).size > 0 ? ALLOW : refuse("NOT_FOUND");
    case "branch.manage": {
      const roles = rolesAt(actor.grants, request.merchantId, request.branchId, now);
      if (roles.has("owner") || roles.has("manager")) return ALLOW;
      return roles.size > 0 ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
    }
  }
}
