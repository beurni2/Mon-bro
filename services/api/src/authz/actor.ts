// Who is asking (spec §32's principals; docs/TECH-DESIGN.md section 6). The session layer (slice 6)
// makes an actor from a verified session, and the actor's grants from the database, never from what
// the client says: the branch the phone shows as active is not part of an actor at all (T6, T20).

/** Studio's roles (spec §32; the contract's StudioRole). */
export type StudioRole = "admin" | "support" | "finance";
export const STUDIO_ROLES: readonly StudioRole[] = ["admin", "support", "finance"];

/** A role at a merchant (spec §18; the contract's StaffRole). */
export type StaffRole = "owner" | "manager" | "sales_clerk" | "cashier" | "finance";
export const STAFF_ROLES: readonly StaffRole[] = ["owner", "manager", "sales_clerk", "cashier", "finance"];

/**
 * A staff grant as the database holds it (spec §26: scoped role and validity; archived for audit).
 * Instants are epoch microseconds, compared with the server's clock (T1).
 */
export interface StaffGrant {
  readonly merchantId: string;
  /** The branch it's for; null only for the owner's grant, which covers every branch of its merchant. */
  readonly branchId: string | null;
  readonly roles: readonly StaffRole[];
  /** When it starts: an invitation counts once accepted. */
  readonly startsAt: bigint;
  /** When it ends by its own terms, if it does. */
  readonly endsAt: bigint | null;
  /** When the owner revoked it, if they did; it then grants nothing, and stays for audit. */
  readonly revokedAt: bigint | null;
}

/** No session: someone browsing (spec §32's guest; T19). */
export interface Guest {
  readonly kind: "guest";
}

/** A signed-in account in the app, buyer and, through its grants, shop staff (spec §18, §32). */
export interface Person {
  readonly kind: "person";
  readonly userId: string;
  readonly grants: readonly StaffGrant[];
}

/** A Studio session (spec §19, §32): its staff member's Studio roles, and its second factor. */
export interface StudioStaff {
  readonly kind: "studio";
  readonly userId: string;
  readonly roles: readonly StudioRole[];
  /** True once the session's second factor is verified; Studio grants nothing before (T21). */
  readonly secondFactorVerified: boolean;
  /**
   * The roles the same person holds at shops, in the app. They open nothing in Studio: they only say whose money this
   * person may not decide about (`money.decide`; FQ150).
   */
  readonly atShops: readonly StaffGrant[];
}

export type Actor = Guest | Person | StudioStaff;

export const GUEST: Guest = Object.freeze({ kind: "guest" });
