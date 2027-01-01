// The authorization module over spec §32's principals and spec §18's branch roles (T6, T7, T20).
import { describe, expect, it } from "vitest";
import { GUEST, STAFF_ROLES, type Person, type StaffGrant, type StaffRole, type StudioStaff } from "./actor.ts";
import { serverNow } from "../time/clock.ts";
import { CAPABILITIES, capabilitiesOf, type Capability } from "./capabilities.ts";
import {
  accessLive,
  decide,
  isActive,
  partIn,
  rolesAt,
  presentationShown,
  storefrontPhotosShown,
  type Decision,
  type Request,
  type StorefrontFacts,
  type UploadPurpose,
} from "./decide.ts";

const NOW_US = 1_796_200_800_000_000n; // 2026-12-02T08:40:00Z, the fixtures' Wednesday, in microseconds
const NOW = serverNow(NOW_US);
const nowAt = (us: bigint) => serverNow(us);
const HOUR = 3_600_000_000n;

const grant = (over: Partial<StaffGrant> & Pick<StaffGrant, "merchantId" | "roles">): StaffGrant => ({
  branchId: null,
  startsAt: NOW_US - HOUR,
  endsAt: null,
  revokedAt: null,
  ...over,
});
const person = (userId: string, grants: StaffGrant[] = []): Person => ({ kind: "person", userId, grants });
const studio = (roles: StudioStaff["roles"], secondFactorVerified = true): StudioStaff => ({
  kind: "studio",
  userId: "usr_staff",
  roles,
  secondFactorVerified,
});

const ALLOW: Decision = { allowed: true };
const NOT_FOUND: Decision = { allowed: false, refusal: "NOT_FOUND" };
const FORBIDDEN: Decision = { allowed: false, refusal: "FORBIDDEN" };
const UNAUTHENTICATED: Decision = { allowed: false, refusal: "UNAUTHENTICATED" };

// Boutique A's merchant has two branches; Wend Électronique is a competitor (the contract's fixtures).
const BOUTIQUE = "mer_boutique_a";
const GOUNGHIN = "br_boutique_a_gounghin";
const PISSY = "br_boutique_a_pissy";
const WEND = "mer_wend";
const WEND_PISSY = "br_wend_pissy";

const owner = person("usr_awa", [grant({ merchantId: BOUTIQUE, roles: ["owner"] })]);
const at = (role: StaffRole, branchId = GOUNGHIN, over: Partial<StaffGrant> = {}) =>
  person(`usr_${role}`, [grant({ merchantId: BOUTIQUE, branchId, roles: [role], ...over })]);
const competitor = person("usr_wend_owner", [grant({ merchantId: WEND, roles: ["owner"] })]);
const competitorStaff = person("usr_wend_manager", [
  grant({ merchantId: WEND, branchId: WEND_PISSY, roles: ["manager"] }),
]);
const ben = person("usr_ben");

describe("the authorization module", () => {
  describe("a guest (spec §32)", () => {
    it("is asked to sign in for anything that isn't public", () => {
      const requests: Request[] = [
        { action: "account.own", ownerId: "usr_ben" },
        { action: "suggestion.own", buyerId: "usr_ben" },
        { action: "intent.own", buyerId: "usr_ben" },
        { action: "price_inquiry.own", buyerId: "usr_ben" },
        { action: "price_alert.own", buyerId: "usr_ben" },
        { action: "favourite.own", buyerId: "usr_ben" },
        { action: "guidance.own", buyerId: "usr_ben", mode: "individual_search", routeMode: "individual_search" },
        {
          action: "guidance.branch",
          branch: { id: GOUNGHIN, merchantId: BOUTIQUE },
          routeMode: "merchant_product_selection",
        },
        { action: "reservation.own", buyerId: "usr_ben" },
        { action: "payment.own", buyerId: "usr_ben" },
        { action: "case.own", buyerId: "usr_ben", openedBy: "buyer" },
        { action: "upload.own", uploaderId: "usr_ben", purpose: "request_photo" },
        { action: "merchant.read", merchantId: BOUTIQUE },
        { action: "branch.read", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } },
        { action: "studio.call", roles: ["admin"] },
        { action: "app.call" },
        { action: "session.own" },
      ];
      for (const request of requests) expect(decide(GUEST, request, NOW), request.action).toEqual(UNAUTHENTICATED);
    });

    it("goes on from a right Studio code towards Studio only with an active Studio role (T21)", () => {
      expect(decide(GUEST, { action: "studio.sign_in", roles: ["support"] }, NOW)).toEqual(ALLOW);
      expect(decide(GUEST, { action: "studio.sign_in", roles: ["admin", "finance"] }, NOW)).toEqual(ALLOW);
      expect(decide(GUEST, { action: "studio.sign_in", roles: [] }, NOW)).toEqual(FORBIDDEN);
    });

    it("lets anyone read a published storefront, the same with a session or without; an unpublished one is missing to all, its own staff included (T7, T16)", () => {
      // Whether one is published is the database's rule (tests/src/db/prices.test.ts; FQ88).
      for (const actor of [GUEST, ben, owner, competitorStaff, studio(["admin"]), studio([], false)]) {
        const asked = (storefront: StorefrontFacts | null) =>
          decide(actor, { action: "storefront.public", storefront }, NOW);
        expect(asked({ published: true }), actor.kind).toEqual(ALLOW);
        expect(asked({ published: false }), actor.kind).toEqual(NOT_FOUND);
        // An id nobody holds.
        expect(asked(null), actor.kind).toEqual(NOT_FOUND);
      }
    });

    it("shows a branch's photos while its storefront is published and neither it nor its merchant is suspended (ADR-056, FQ89)", () => {
      expect(storefrontPhotosShown({ published: true, suspended: false })).toBe(true);
      // Suspended from S14: the storefront stays published, closed, with no photo.
      expect(storefrontPhotosShown({ published: true, suspended: true })).toBe(false);
      // Not published: never, suspended or not.
      expect(storefrontPhotosShown({ published: false, suspended: false })).toBe(false);
      expect(storefrontPhotosShown({ published: false, suspended: true })).toBe(false);
    });

    it("shows what a shop says of itself as its photos, and only while it's open on Mon Bro (FQ166, ADR-102)", () => {
      const shown = (published: boolean, suspended: boolean, open: boolean) =>
        presentationShown({ published, suspended, open });
      expect(shown(true, false, true)).toBe(true);
      // Its zone or its city closed.
      expect(shown(true, false, false)).toBe(false);
      expect(shown(true, true, true)).toBe(false);
      expect(shown(false, false, true)).toBe(false);
    });
  });

  describe("the session check, before a request's body is read (T7)", () => {
    it("lets any signed-in actor end its own session", () => {
      for (const actor of [ben, owner, studio(["support"]), studio([], false)]) {
        expect(decide(actor, { action: "session.own" }, NOW), actor.kind).toEqual(ALLOW);
      }
    });

    it("lets an app account call the app's operations, and asks a Studio session to sign in to the app", () => {
      expect(decide(ben, { action: "app.call" }, NOW)).toEqual(ALLOW);
      expect(decide(competitorStaff, { action: "app.call" }, NOW)).toEqual(ALLOW);
      expect(decide(studio(["admin"]), { action: "app.call" }, NOW)).toEqual(UNAUTHENTICATED);
    });
  });

  describe("a buyer's own account (spec §32)", () => {
    it("is the buyer's alone; another account's answers as if it didn't exist (T7)", () => {
      expect(decide(ben, { action: "account.own", ownerId: "usr_ben" }, NOW)).toEqual(ALLOW);
      expect(decide(ben, { action: "account.own", ownerId: "usr_debby" }, NOW)).toEqual(NOT_FOUND);
      expect(decide(owner, { action: "account.own", ownerId: "usr_ben" }, NOW)).toEqual(NOT_FOUND);
    });

    it("isn't reached from a Studio session, which isn't the app's", () => {
      expect(decide(studio(["admin"]), { action: "account.own", ownerId: "usr_staff" }, NOW)).toEqual(UNAUTHENTICATED);
    });
  });

  describe("a buyer's support case (spec §17, §32; B30)", () => {
    it("is its buyer's alone: to another buyer, a shop's owner or its staff it's missing (T7)", () => {
      expect(decide(ben, { action: "case.own", buyerId: "usr_ben", openedBy: "buyer" }, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("manager"), competitor, person("usr_debby")]) {
        expect(decide(actor, { action: "case.own", buyerId: "usr_ben", openedBy: "buyer" }, NOW), actor.userId).toEqual(
          NOT_FOUND,
        );
      }
    });

    it("is missing to its own account's buyer once Studio opened it, a number perhaps in other hands; and so is a shop's", () => {
      for (const openedBy of ["studio", "shop"] as const)
        expect(decide(ben, { action: "case.own", buyerId: "usr_ben", openedBy }, NOW), openedBy).toEqual(NOT_FOUND);
    });

    it("isn't reached from a Studio session, which reads cases through Studio's own operations", () => {
      expect(decide(studio(["support"]), { action: "case.own", buyerId: "usr_staff", openedBy: "buyer" }, NOW)).toEqual(
        UNAUTHENTICATED,
      );
    });
  });

  describe("a branch's own cases (spec §17, §18; M19; T7, T20)", () => {
    const KINDS = ["dispute", "sale", "restriction", "payment_taken_back", "not_collected", "payout"] as const;
    const branch = { id: GOUNGHIN, merchantId: BOUTIQUE };
    /** The kinds `actor` may read and open there; each other's refusal. */
    const read = (actor: Person | StudioStaff, where = branch) =>
      KINDS.map((kind) => decide(actor, { action: "branch.case", branch: where, kind }, NOW));

    it("are its owner's; a manager's but for a payout; its finance's about a payout alone; and refused to its counter", () => {
      expect(read(owner)).toEqual([ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, ALLOW]);
      expect(read(at("manager"))).toEqual([ALLOW, ALLOW, ALLOW, ALLOW, ALLOW, FORBIDDEN]);
      expect(read(at("finance"))).toEqual([FORBIDDEN, FORBIDDEN, FORBIDDEN, FORBIDDEN, FORBIDDEN, ALLOW]);
      for (const role of ["cashier", "sales_clerk"] as const)
        expect(read(at(role)), role).toEqual(KINDS.map(() => FORBIDDEN));
    });

    it("are missing to anyone else, its own staff elsewhere and those who left included, and to Studio's session", () => {
      const left = at("manager", GOUNGHIN, { revokedAt: NOW_US });
      for (const actor of [competitor, competitorStaff, ben, at("manager", PISSY), left])
        expect(read(actor), actor.userId).toEqual(KINDS.map(() => NOT_FOUND));
      expect(read(studio(["admin"]))).toEqual(KINDS.map(() => UNAUTHENTICATED));
    });
  });

  describe("a case in Studio, by its kind (S04, S07; spec §32; FQ71; T7)", () => {
    const MONEY = [
      ...["shop_sale", "shop_payout", "money_recovery", "purchase_not_collected", "purchase_not_supplied"],
    ];
    const EVERY = [
      ...["pickup_problem", "purchase_problem", "account_recovery", "deletion_request", "other", "shop_restriction"],
      ...["payment_problem", ...MONEY],
    ];
    const read = (actor: Person | StudioStaff) =>
      EVERY.filter((kind) => decide(actor, { action: "case.studio", kind }, NOW).allowed);

    it("is support's and administration's, whatever it's about; finance's about money alone, and any other missing to it", () => {
      expect(read(studio(["support"]))).toEqual(EVERY);
      expect(read(studio(["admin"]))).toEqual(EVERY);
      expect(read(studio(["finance"]))).toEqual(["payment_problem", ...MONEY]);
      expect(read(studio(["finance", "support"]))).toEqual(EVERY);
      for (const kind of ["pickup_problem", "a kind that doesn't exist yet"])
        expect(decide(studio(["finance"]), { action: "case.studio", kind }, NOW), kind).toEqual(NOT_FOUND);
    });

    it("is nobody's from the app", () => {
      expect(decide(owner, { action: "case.studio", kind: "shop_sale" }, NOW)).toEqual(FORBIDDEN);
    });
  });

  describe("a proof (S07; spec §32; T7, T14)", () => {
    const own = (actor: Person | StudioStaff, uploaderId: string, purpose = "studio_proof") =>
      decide(actor, { action: "proof.own", uploaderId, purpose }, NOW);
    it("is the operator's who uploaded it, whatever their role; another's, or an upload that isn't one, is missing", () => {
      for (const role of ["support", "finance", "admin"] as const) {
        expect(own(studio([role]), "usr_staff"), role).toEqual(ALLOW);
        for (const [uploader, purpose] of [
          ["usr_other", "studio_proof"],
          ["usr_staff", "catalog_image"],
          ["", ""],
        ] as const)
          expect(own(studio([role]), uploader, purpose), `${role} ${uploader} ${purpose}`).toEqual(NOT_FOUND);
      }
    });
    it("opens its file to finance and administration alone", () => {
      const read = (actor: Person | StudioStaff) => decide(actor, { action: "proof.read" }, NOW);
      expect([read(studio(["finance"])), read(studio(["admin"]))]).toEqual([ALLOW, ALLOW]);
      expect(read(studio(["support"]))).toEqual(FORBIDDEN);
      expect(read(studio(["support", "finance"]))).toEqual(ALLOW);
    });
    it("is nobody's from the app, whoever uploaded it", () => {
      for (const actor of [owner, ben]) {
        expect(own(actor, actor.userId), actor.userId).not.toEqual(ALLOW);
        expect(decide(actor, { action: "proof.read" }, NOW), actor.userId).not.toEqual(ALLOW);
      }
      expect(decide(GUEST, { action: "proof.read" }, NOW)).toEqual(UNAUTHENTICATED);
    });
  });

  describe("a buyer's suggestion of a missing product (cat §6.3; FQ55)", () => {
    it("is its buyer's alone: to another buyer, a shop's owner or its staff it's missing (T7)", () => {
      expect(decide(ben, { action: "suggestion.own", buyerId: "usr_ben" }, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("manager"), competitor, person("usr_debby")]) {
        expect(decide(actor, { action: "suggestion.own", buyerId: "usr_ben" }, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("isn't reached from a Studio session, which reads it through Studio's own operations", () => {
      expect(decide(studio(["admin"]), { action: "suggestion.own", buyerId: "usr_staff" }, NOW)).toEqual(
        UNAUTHENTICATED,
      );
    });
  });

  describe("a buyer's request and own uploads (spec §4; T7, T8, T14)", () => {
    it("shows a request to its buyer alone: to another buyer, a shop's owner or its staff it's missing", () => {
      expect(decide(ben, { action: "intent.own", buyerId: "usr_ben" }, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("sales_clerk"), competitor, competitorStaff, person("usr_debby")]) {
        expect(decide(actor, { action: "intent.own", buyerId: "usr_ben" }, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("shows a price asked for to its buyer alone, never to a shop that answered it (T8, T11)", () => {
      const request: Request = { action: "price_inquiry.own", buyerId: "usr_ben" };
      expect(decide(ben, request, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("sales_clerk"), competitor, competitorStaff, person("usr_debby")]) {
        expect(decide(actor, request, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("shows a price alert, and the price it waits for, to its buyer alone, never to a shop (T8, A12)", () => {
      const request: Request = { action: "price_alert.own", buyerId: "usr_ben" };
      expect(decide(ben, request, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("sales_clerk"), competitor, competitorStaff, person("usr_debby")]) {
        expect(decide(actor, request, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("shows what a buyer keeps to that buyer alone, never to the shop kept (T7)", () => {
      const request: Request = { action: "favourite.own", buyerId: "usr_ben" };
      expect(decide(ben, request, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("sales_clerk"), competitor, person("usr_debby")]) {
        expect(decide(actor, request, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("shows a guidance session to its buyer alone, on its own mode's route: to anyone else, or on another mode's route, it's missing (T7, T66)", () => {
      const own = { action: "guidance.own", buyerId: "usr_ben", mode: "individual_search" } as const;
      expect(decide(ben, { ...own, routeMode: "individual_search" }, NOW)).toEqual(ALLOW);
      for (const routeMode of [
        "merchant_product_selection",
        "merchant_private_offer",
        "merchant_offering_plan_creation",
        "",
      ]) {
        expect(decide(ben, { ...own, routeMode }, NOW), routeMode).toEqual(NOT_FOUND);
      }
      for (const actor of [owner, at("sales_clerk"), competitor, competitorStaff, person("usr_debby")]) {
        expect(decide(actor, { ...own, routeMode: "individual_search" }, NOW), actor.userId).toEqual(NOT_FOUND);
      }
      expect(decide(studio(["admin"]), { ...own, routeMode: "individual_search" }, NOW)).toEqual(UNAUTHENTICATED);
    });

    it("starts a shop's Mes produits search for whoever holds a catalog task at the branch, an offer's guidance for `answer_requests` and a plan's terms for `publish_offers`: its other staff refused, anyone else answered as missing (T7, T20; FQ41)", () => {
      const branch = { id: GOUNGHIN, merchantId: BOUTIQUE };
      const search = { action: "guidance.branch", branch, routeMode: "merchant_product_selection" } as const;
      const offer = { action: "guidance.branch", branch, routeMode: "merchant_private_offer" } as const;
      const plan = { action: "guidance.branch", branch, routeMode: "merchant_offering_plan_creation" } as const;
      for (const actor of [owner, at("manager"), at("sales_clerk")]) {
        expect(decide(actor, search, NOW), actor.userId).toEqual(ALLOW);
        expect(decide(actor, offer, NOW), actor.userId).toEqual(ALLOW);
      }
      for (const actor of [at("cashier"), at("finance")]) {
        expect(decide(actor, search, NOW), actor.userId).toEqual(FORBIDDEN);
        expect(decide(actor, offer, NOW), actor.userId).toEqual(FORBIDDEN);
        expect(decide(actor, plan, NOW), actor.userId).toEqual(FORBIDDEN);
      }
      // A plan is published by the owner or a manager.
      for (const actor of [owner, at("manager")]) expect(decide(actor, plan, NOW), actor.userId).toEqual(ALLOW);
      expect(decide(at("sales_clerk"), plan, NOW)).toEqual(FORBIDDEN);
      // A manager of the other branch, the competitor, a buyer: the branch doesn't exist for them.
      for (const actor of [at("manager", PISSY), competitor, competitorStaff, ben]) {
        expect(decide(actor, search, NOW), actor.userId).toEqual(NOT_FOUND);
        expect(decide(actor, offer, NOW), actor.userId).toEqual(NOT_FOUND);
        expect(decide(actor, plan, NOW), actor.userId).toEqual(NOT_FOUND);
      }
      // A grant that ended: no longer staff there.
      expect(decide(at("sales_clerk", GOUNGHIN, { endsAt: NOW_US - 1n }), search, NOW)).toEqual(NOT_FOUND);
      expect(decide(studio(["admin"]), search, NOW)).toEqual(UNAUTHENTICATED);
    });

    it("shows a shop's session to its maker alone, at its branch, on its own mode's route: a colleague's, another branch's or another mode's is missing, and staff without the task are refused whatever the session (T7, T66)", () => {
      const branch = { id: GOUNGHIN, merchantId: BOUTIQUE };
      const clerk = at("sales_clerk");
      const session = { ownerId: clerk.userId, branchId: GOUNGHIN, mode: "merchant_product_selection" };
      const asked = { action: "guidance.branch", branch, routeMode: "merchant_product_selection", session } as const;
      expect(decide(clerk, asked, NOW)).toEqual(ALLOW);
      // A colleague with the same task, the owner included: not theirs.
      for (const actor of [owner, at("manager")]) expect(decide(actor, asked, NOW), actor.userId).toEqual(NOT_FOUND);
      expect(decide(clerk, { ...asked, session: { ...session, branchId: PISSY } }, NOW)).toEqual(NOT_FOUND);
      expect(decide(clerk, { ...asked, routeMode: "merchant_private_offer" }, NOW)).toEqual(NOT_FOUND);
      expect(decide(clerk, { ...asked, session: { ...session, mode: "individual_search" } }, NOW)).toEqual(NOT_FOUND);
      // Its maker as a cashier now: refused before the session is looked at.
      const demoted = person(clerk.userId, [grant({ merchantId: BOUTIQUE, branchId: GOUNGHIN, roles: ["cashier"] })]);
      expect(decide(demoted, asked, NOW)).toEqual(FORBIDDEN);
      expect(decide(at("cashier"), asked, NOW)).toEqual(FORBIDDEN);
      // Its maker no longer staff there: the branch, and so the session, doesn't exist for them.
      const gone = person(clerk.userId, [
        grant({ merchantId: BOUTIQUE, branchId: GOUNGHIN, roles: ["sales_clerk"], revokedAt: NOW_US - 1n }),
      ]);
      expect(decide(gone, asked, NOW)).toEqual(NOT_FOUND);
      expect(decide(competitor, asked, NOW)).toEqual(NOT_FOUND);
    });

    it("shows a reservation and its code to its buyer alone: to another buyer, the branch's owner or its cashier it's missing (T13)", () => {
      expect(decide(ben, { action: "reservation.own", buyerId: "usr_ben" }, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("cashier"), at("sales_clerk"), competitor, competitorStaff, person("usr_debby")]) {
        expect(decide(actor, { action: "reservation.own", buyerId: "usr_ben" }, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("shows a payment to its buyer alone: to another buyer, and to everyone at the shop, it's missing (T7, T9)", () => {
      expect(decide(ben, { action: "payment.own", buyerId: "usr_ben" }, NOW)).toEqual(ALLOW);
      for (const actor of [owner, at("manager"), at("cashier"), at("finance"), competitor, person("usr_debby")]) {
        expect(decide(actor, { action: "payment.own", buyerId: "usr_ben" }, NOW), actor.userId).toEqual(NOT_FOUND);
      }
    });

    it("shows a buyer's upload to its uploader alone, and only for a buyer's purpose", () => {
      for (const purpose of ["request_photo", "case_evidence"]) {
        expect(decide(ben, { action: "upload.own", uploaderId: "usr_ben", purpose }, NOW), purpose).toEqual(ALLOW);
      }
      for (const purpose of ["catalog_image", "branch_photo", "verification_document", "catalog_photo", ""]) {
        expect(decide(ben, { action: "upload.own", uploaderId: "usr_ben", purpose }, NOW), purpose).toEqual(NOT_FOUND);
      }
      for (const actor of [owner, at("manager"), competitor, person("usr_debby")]) {
        expect(
          decide(actor, { action: "upload.own", uploaderId: "usr_ben", purpose: "request_photo" }, NOW),
          actor.userId,
        ).toEqual(NOT_FOUND);
      }
      // A shop's upload is read here as nobody's (getMyUpload passes "" for a merchant's upload).
      expect(decide(ben, { action: "upload.own", uploaderId: "", purpose: "request_photo" }, NOW)).toEqual(NOT_FOUND);
    });

    it("isn't reached from a Studio session, which reads requests through Studio's own operations", () => {
      for (const request of [
        { action: "intent.own", buyerId: "usr_staff" },
        { action: "price_inquiry.own", buyerId: "usr_staff" },
        { action: "price_alert.own", buyerId: "usr_staff" },
        { action: "favourite.own", buyerId: "usr_staff" },
        { action: "reservation.own", buyerId: "usr_staff" },
        { action: "payment.own", buyerId: "usr_staff" },
        { action: "upload.own", uploaderId: "usr_staff", purpose: "request_photo" },
      ] satisfies Request[]) {
        expect(decide(studio(["admin"]), request, NOW), request.action).toEqual(UNAUTHENTICATED);
      }
    });
  });

  describe("a merchant's roles (spec §18; T20)", () => {
    it("give the owner the merchant's full record, its changes and its staff", () => {
      for (const action of ["merchant.read", "merchant.manage", "staff.manage", "grant.revoke"] as const) {
        expect(decide(owner, { action, merchantId: BOUTIQUE }, NOW), action).toEqual(ALLOW);
      }
    });

    it("refuse the merchant's record, changes and staff to its other staff, who can see it, and hide a grant from them", () => {
      for (const role of STAFF_ROLES.filter((r) => r !== "owner")) {
        const staff = at(role);
        expect(decide(staff, { action: "merchant.read", merchantId: BOUTIQUE }, NOW), role).toEqual(FORBIDDEN);
        expect(decide(staff, { action: "merchant.manage", merchantId: BOUTIQUE }, NOW), role).toEqual(FORBIDDEN);
        // listStaffGrants and inviteStaff list FORBIDDEN; revokeStaffGrant, named by the grant, doesn't.
        expect(decide(staff, { action: "staff.manage", merchantId: BOUTIQUE }, NOW), role).toEqual(FORBIDDEN);
        expect(decide(staff, { action: "grant.revoke", merchantId: BOUTIQUE }, NOW), role).toEqual(NOT_FOUND);
      }
    });

    it("show an invitation to the account of the number it was sent to, then only to the account that accepted it (T7, T21)", () => {
      const INVITED = "+22670000001";
      const invitation = (callerPhone: string | null, acceptedBy: string | null = null): Request => ({
        action: "invitation.accept",
        invitedPhone: INVITED,
        callerPhone,
        acceptedBy,
      });
      expect(decide(ben, invitation(INVITED), NOW)).toEqual(ALLOW);
      // Anyone else, the merchant's owner included, or someone with no verified number: as missing.
      for (const [actor, phone] of [
        [owner, "+22670000002"],
        [competitor, "+22670000003"],
        [ben, "+22670000004"],
        [ben, null],
      ] as const) {
        expect(decide(actor, invitation(phone), NOW), `${actor.userId} ${String(phone)}`).toEqual(NOT_FOUND);
      }
      // Once accepted, the account that accepted, whatever number signs in now.
      expect(decide(ben, invitation(INVITED, "usr_ben"), NOW)).toEqual(ALLOW);
      expect(decide(ben, invitation("+22670000004", "usr_ben"), NOW)).toEqual(ALLOW);
      expect(decide(owner, invitation(INVITED, "usr_ben"), NOW)).toEqual(NOT_FOUND);
      // An invitation whose number was cleared after it closed: no one's, not even that number's.
      const cleared: Request = {
        action: "invitation.accept",
        invitedPhone: null,
        callerPhone: INVITED,
        acceptedBy: null,
      };
      expect(decide(ben, cleared, NOW)).toEqual(NOT_FOUND);
      expect(decide(GUEST, invitation(INVITED), NOW)).toEqual(UNAUTHENTICATED);
      expect(decide(studio(["admin"]), invitation(INVITED), NOW)).toEqual(UNAUTHENTICATED);
    });

    it("hide a merchant from a competitor, its staff and a buyer (T7, T10)", () => {
      for (const actor of [competitor, competitorStaff, ben]) {
        for (const action of ["merchant.read", "merchant.manage", "staff.manage", "grant.revoke"] as const) {
          expect(decide(actor, { action, merchantId: BOUTIQUE }, NOW), `${actor.userId} ${action}`).toEqual(NOT_FOUND);
        }
        expect(decide(actor, { action: "branch.read", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW)).toEqual(
          NOT_FOUND,
        );
        expect(decide(actor, { action: "branch.manage", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW)).toEqual(
          NOT_FOUND,
        );
      }
    });

    it("show a branch to the owner and to that branch's own staff, and hide it from another branch's (T7)", () => {
      expect(decide(owner, { action: "branch.read", branch: { id: PISSY, merchantId: BOUTIQUE } }, NOW)).toEqual(ALLOW);
      for (const role of STAFF_ROLES.filter((r) => r !== "owner")) {
        expect(
          decide(at(role), { action: "branch.read", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW),
          role,
        ).toEqual(ALLOW);
        expect(
          decide(at(role), { action: "branch.read", branch: { id: PISSY, merchantId: BOUTIQUE } }, NOW),
          role,
        ).toEqual(NOT_FOUND);
      }
    });

    it("let the owner or a manager there change a branch and its stock; refuse its other staff; hide it from other branches'", () => {
      const branch = { action: "branch.manage", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } } as const;
      expect(decide(owner, branch, NOW)).toEqual(ALLOW);
      expect(decide(at("manager"), branch, NOW)).toEqual(ALLOW);
      for (const role of ["sales_clerk", "cashier", "finance"] as const)
        expect(decide(at(role), branch, NOW), role).toEqual(FORBIDDEN);
      expect(decide(at("manager", PISSY), branch, NOW)).toEqual(NOT_FOUND);
    });

    it("never take a merchant-wide grant from anyone but the owner", () => {
      const wide = at("manager", GOUNGHIN, { branchId: null });
      expect(rolesAt(wide.grants, { id: GOUNGHIN, merchantId: BOUTIQUE }, NOW).size).toBe(0);
      expect(decide(wide, { action: "branch.read", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW)).toEqual(
        NOT_FOUND,
      );
    });

    it("never let a grant at one merchant reach another's branch with the same id", () => {
      const elsewhere = person("usr_x", [grant({ merchantId: WEND, branchId: GOUNGHIN, roles: ["manager"] })]);
      expect(
        decide(elsewhere, { action: "branch.manage", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW),
      ).toEqual(NOT_FOUND);
    });

    it("combine the roles of several grants at one branch", () => {
      const both = person("usr_y", [
        grant({ merchantId: BOUTIQUE, branchId: GOUNGHIN, roles: ["cashier"] }),
        grant({ merchantId: BOUTIQUE, branchId: GOUNGHIN, roles: ["manager"] }),
      ]);
      expect([...rolesAt(both.grants, { id: GOUNGHIN, merchantId: BOUTIQUE }, NOW)].sort()).toEqual([
        "cashier",
        "manager",
      ]);
      expect(decide(both, { action: "branch.manage", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW)).toEqual(
        ALLOW,
      );
    });
  });

  describe("a grant's validity, by the server's clock (spec §26; T1)", () => {
    it("counts from its start until it ends or is revoked, the end itself excluded", () => {
      const g = grant({ merchantId: BOUTIQUE, roles: ["owner"], startsAt: NOW_US, endsAt: NOW_US + HOUR });
      expect(isActive(g, nowAt(NOW_US - 1n))).toBe(false);
      expect(isActive(g, NOW)).toBe(true);
      expect(isActive(g, nowAt(NOW_US + HOUR - 1n))).toBe(true);
      expect(isActive(g, nowAt(NOW_US + HOUR))).toBe(false);
      expect(isActive({ ...g, endsAt: null, revokedAt: NOW_US + 10n }, nowAt(NOW_US + 10n))).toBe(false);
    });

    it("gives nothing once revoked or expired: a revoked manager is hidden, as anyone outside", () => {
      const revoked = at("manager", GOUNGHIN, { revokedAt: NOW_US - 1n });
      const expired = at("manager", GOUNGHIN, { endsAt: NOW_US });
      const pending = at("manager", GOUNGHIN, { startsAt: NOW_US + 1n });
      for (const actor of [revoked, expired, pending]) {
        expect(decide(actor, { action: "branch.read", branch: { id: GOUNGHIN, merchantId: BOUTIQUE } }, NOW)).toEqual(
          NOT_FOUND,
        );
        expect(decide(actor, { action: "merchant.read", merchantId: BOUTIQUE }, NOW)).toEqual(NOT_FOUND);
      }
      const revokedOwner = person("usr_awa", [grant({ merchantId: BOUTIQUE, roles: ["owner"], revokedAt: NOW_US })]);
      expect(decide(revokedOwner, { action: "staff.manage", merchantId: BOUTIQUE }, NOW)).toEqual(NOT_FOUND);
      expect(decide(revokedOwner, { action: "grant.revoke", merchantId: BOUTIQUE }, NOW)).toEqual(NOT_FOUND);
    });
  });

  describe("the active branch the phone shows (T6, T20)", () => {
    it("isn't part of an actor: only the grants decide", () => {
      // A cashier at Gounghin, whose phone says Pissy is active, gets nothing at Pissy: the request
      // names the object's own branch, from the database.
      const cashier = at("cashier", GOUNGHIN);
      expect(Object.keys(cashier).sort()).toEqual(["grants", "kind", "userId"]);
      expect(decide(cashier, { action: "branch.read", branch: { id: PISSY, merchantId: BOUTIQUE } }, NOW)).toEqual(
        NOT_FOUND,
      );
    });
  });

  describe("a capability at a branch (spec §18; T20; FQ35)", () => {
    const gounghin = { id: GOUNGHIN, merchantId: BOUTIQUE };
    const ask = (actor: Person, capability: Capability, branch = gounghin) =>
      decide(actor, { action: "branch.capability", branch, capability }, NOW);

    it("is the role's: the owner anywhere at its merchant, each other role at its own branch", () => {
      for (const capability of CAPABILITIES) {
        expect(ask(owner, capability)).toEqual(ALLOW);
        expect(ask(owner, capability, { id: PISSY, merchantId: BOUTIQUE })).toEqual(ALLOW);
      }
      expect(ask(at("sales_clerk"), "answer_requests")).toEqual(ALLOW);
      expect(ask(at("sales_clerk"), "adjust_stock")).toEqual(FORBIDDEN);
      expect(ask(at("cashier"), "confirm_pickups")).toEqual(ALLOW);
      expect(ask(at("cashier"), "answer_requests")).toEqual(FORBIDDEN);
      expect(ask(at("finance"), "view_settlements")).toEqual(ALLOW);
      expect(ask(at("finance"), "confirm_pickups")).toEqual(FORBIDDEN);
      expect(ask(at("manager"), "adjust_stock")).toEqual(ALLOW);
      expect(ask(at("manager"), "confirm_pickups")).toEqual(FORBIDDEN);
      expect(ask(at("manager"), "manage_staff")).toEqual(FORBIDDEN);
    });

    it("is nothing at another branch or merchant, which doesn't exist for them (T7)", () => {
      expect(ask(at("cashier", PISSY), "confirm_pickups")).toEqual(NOT_FOUND);
      expect(ask(competitorStaff, "adjust_stock")).toEqual(NOT_FOUND);
      expect(ask(competitor, "answer_requests")).toEqual(NOT_FOUND);
      expect(ask(ben, "answer_requests")).toEqual(NOT_FOUND);
    });

    it("reads the shop's payout account wherever it reads payouts, and hides it from another shop (FQ129; T7)", () => {
      const reads = (actor: Person) => decide(actor, { action: "payout_account.read", merchantId: BOUTIQUE }, NOW);
      expect(reads(owner)).toEqual(ALLOW);
      expect(reads(at("finance"))).toEqual(ALLOW);
      expect(reads(at("finance", PISSY))).toEqual(ALLOW);
      for (const role of ["manager", "sales_clerk", "cashier"] as const)
        expect(reads(at(role)), role).toEqual(FORBIDDEN);
      expect(reads(at("finance", GOUNGHIN, { endsAt: NOW_US }))).toEqual(NOT_FOUND);
      for (const actor of [competitor, competitorStaff, ben]) expect(reads(actor)).toEqual(NOT_FOUND);
    });

    it("ends with its grant: before its start, at its end, once revoked", () => {
      expect(ask(at("cashier", GOUNGHIN, { startsAt: NOW_US + 1n }), "confirm_pickups")).toEqual(NOT_FOUND);
      expect(ask(at("cashier", GOUNGHIN, { endsAt: NOW_US }), "confirm_pickups")).toEqual(NOT_FOUND);
      expect(ask(at("cashier", GOUNGHIN, { revokedAt: NOW_US }), "confirm_pickups")).toEqual(NOT_FOUND);
    });

    it("adds two roles' capabilities at one branch, and lists them in the contract's order", () => {
      expect(capabilitiesOf(["cashier", "sales_clerk"])).toEqual([
        "answer_requests",
        "confirm_prices",
        "confirm_pickups",
      ]);
      expect(capabilitiesOf(["owner"])).toEqual(CAPABILITIES);
      expect(capabilitiesOf([])).toEqual([]);
    });
  });

  describe("a proposal of a missing product (proposeVariant; M07; T7, T20)", () => {
    const gounghin = { id: GOUNGHIN, merchantId: BOUTIQUE };
    const ask = (actor: Person, branch = gounghin) => decide(actor, { action: "catalog.propose", branch }, NOW);

    it("comes from whoever's tasks at the branch name a variant: the owner, a manager, a sales clerk", () => {
      expect(ask(owner)).toEqual(ALLOW);
      expect(ask(owner, { id: PISSY, merchantId: BOUTIQUE })).toEqual(ALLOW);
      expect(ask(at("manager"))).toEqual(ALLOW);
      expect(ask(at("sales_clerk"))).toEqual(ALLOW);
    });

    it("is refused to the branch's cashier and finance, who see it; hidden from anyone else", () => {
      expect(ask(at("cashier"))).toEqual(FORBIDDEN);
      expect(ask(at("finance"))).toEqual(FORBIDDEN);
      expect(ask(at("sales_clerk", PISSY))).toEqual(NOT_FOUND);
      expect(ask(competitorStaff)).toEqual(NOT_FOUND);
      expect(ask(competitor)).toEqual(NOT_FOUND);
      expect(ask(ben)).toEqual(NOT_FOUND);
      expect(ask(at("sales_clerk", GOUNGHIN, { revokedAt: NOW_US }))).toEqual(NOT_FOUND);
      expect(decide(GUEST, { action: "catalog.propose", branch: gounghin }, NOW)).toEqual(UNAUTHENTICATED);
      expect(decide(studio(["admin"]), { action: "catalog.propose", branch: gounghin }, NOW)).toEqual(UNAUTHENTICATED);
    });

    it("comes with a cashier's grant once another role there names a variant", () => {
      const both = person("usr_both", [
        grant({ merchantId: BOUTIQUE, branchId: GOUNGHIN, roles: ["cashier", "sales_clerk"] }),
      ]);
      expect(ask(both)).toEqual(ALLOW);
    });
  });

  describe("uploads (createUpload, getUpload; ADR-010, T6, T7)", () => {
    const create = (purpose: UploadPurpose): Request => ({
      action: "upload.create",
      merchantId: BOUTIQUE,
      purpose,
    });

    it("takes a verification document from the merchant's owner alone, who alone submits it", () => {
      expect(decide(owner, create("verification_document"), NOW)).toEqual(ALLOW);
      for (const role of ["manager", "sales_clerk", "cashier", "finance"] as const) {
        expect(decide(at(role), create("verification_document"), NOW), role).toEqual(FORBIDDEN);
      }
      expect(decide(competitor, create("verification_document"), NOW)).toEqual(NOT_FOUND);
      expect(decide(ben, create("verification_document"), NOW)).toEqual(NOT_FOUND);
    });

    it("takes a photo from the owner or whoever holds manage_branches at one of its branches (FQ35)", () => {
      for (const purpose of ["branch_photo", "catalog_photo"] as const) {
        expect(decide(owner, create(purpose), NOW), purpose).toEqual(ALLOW);
        expect(decide(at("manager", PISSY), create(purpose), NOW), purpose).toEqual(ALLOW);
        for (const role of ["sales_clerk", "cashier", "finance"] as const) {
          expect(decide(at(role), create(purpose), NOW), `${role} ${purpose}`).toEqual(FORBIDDEN);
        }
        expect(decide(competitorStaff, create(purpose), NOW), purpose).toEqual(NOT_FOUND);
        expect(decide(ben, create(purpose), NOW), purpose).toEqual(NOT_FOUND);
      }
    });

    it("takes an offer's photo also from whoever answers requests at one of its branches (spec §18; T71)", () => {
      expect(decide(owner, create("offer_photo"), NOW)).toEqual(ALLOW);
      expect(decide(at("manager", PISSY), create("offer_photo"), NOW)).toEqual(ALLOW);
      expect(decide(at("sales_clerk"), create("offer_photo"), NOW)).toEqual(ALLOW);
      for (const role of ["cashier", "finance"] as const) {
        expect(decide(at(role), create("offer_photo"), NOW), role).toEqual(FORBIDDEN);
      }
      expect(decide(competitorStaff, create("offer_photo"), NOW)).toEqual(NOT_FOUND);
      expect(decide(ben, create("offer_photo"), NOW)).toEqual(NOT_FOUND);
      const revoked = at("sales_clerk", GOUNGHIN, { revokedAt: NOW_US - 1n });
      expect(decide(revoked, create("offer_photo"), NOW)).toEqual(NOT_FOUND);
    });

    it("takes a shop's own photo of a product from whoever may list products at one of its branches (M07; ADR-104)", () => {
      for (const actor of [owner, at("manager", PISSY), at("sales_clerk")])
        expect(decide(actor, create("product_photo"), NOW), actor.userId).toEqual(ALLOW);
      for (const role of ["cashier", "finance"] as const)
        expect(decide(at(role), create("product_photo"), NOW), role).toEqual(FORBIDDEN);
      const revoked = at("sales_clerk", GOUNGHIN, { revokedAt: NOW_US - 1n });
      for (const actor of [competitorStaff, competitor, ben, revoked])
        expect(decide(actor, create("product_photo"), NOW), actor.userId).toEqual(NOT_FOUND);
      expect(decide(GUEST, create("product_photo"), NOW)).toEqual(UNAUTHENTICATED);
      expect(decide(studio(["admin"]), create("product_photo"), NOW)).toEqual(UNAUTHENTICATED);
    });

    it("takes a photo for one of the shop's cases from whoever may open one: its owner, a manager, its finance (M19)", () => {
      for (const actor of [owner, at("manager", PISSY), at("finance")])
        expect(decide(actor, create("case_evidence"), NOW), actor.userId).toEqual(ALLOW);
      for (const role of ["sales_clerk", "cashier"] as const)
        expect(decide(at(role), create("case_evidence"), NOW), role).toEqual(FORBIDDEN);
      for (const actor of [competitorStaff, ben, at("finance", GOUNGHIN, { revokedAt: NOW_US })])
        expect(decide(actor, create("case_evidence"), NOW), actor.userId).toEqual(NOT_FOUND);
    });

    it("counts only active grants: a revoked manager is refused as staff no longer is", () => {
      const revoked = at("manager", GOUNGHIN, { revokedAt: NOW_US - 1n });
      expect(decide(revoked, create("branch_photo"), NOW)).toEqual(NOT_FOUND);
      const later = at("manager", GOUNGHIN, { startsAt: NOW_US + HOUR });
      expect(decide(later, create("branch_photo"), NOW)).toEqual(NOT_FOUND);
    });

    it("shows an upload to its uploader alone, while they may still make it; to anyone else it's missing", () => {
      const read = (
        uploaderId: string,
        purpose: "verification_document" | "branch_photo" = "branch_photo",
      ): Request => ({
        action: "upload.read",
        merchantId: BOUTIQUE,
        purpose,
        uploaderId,
      });
      const manager = at("manager", PISSY);
      expect(decide(manager, read(manager.userId), NOW)).toEqual(ALLOW);
      expect(decide(owner, read(manager.userId), NOW)).toEqual(NOT_FOUND);
      expect(decide(owner, read(owner.userId, "verification_document"), NOW)).toEqual(ALLOW);
      expect(decide(at("cashier"), read("usr_cashier"), NOW)).toEqual(NOT_FOUND);
      const revoked = at("manager", PISSY, { revokedAt: NOW_US - 1n });
      expect(decide(revoked, read(revoked.userId), NOW)).toEqual(NOT_FOUND);
      expect(decide(GUEST, read("usr_manager"), NOW)).toEqual(UNAUTHENTICATED);
      expect(decide(studio(["admin"]), read("usr_staff"), NOW)).toEqual(UNAUTHENTICATED);
    });
  });

  describe("Studio (spec §32: least privilege, staff MFA)", () => {
    it("lets a Studio session through with a role the operation names, its second factor verified", () => {
      expect(decide(studio(["support"]), { action: "studio.call", roles: ["admin", "support"] }, NOW)).toEqual(ALLOW);
      expect(decide(studio(["finance", "admin"]), { action: "studio.call", roles: ["admin"] }, NOW)).toEqual(ALLOW);
    });

    it("refuses before anything is looked up: another role, no second factor, an app session (T21)", () => {
      expect(decide(studio(["support"]), { action: "studio.call", roles: ["admin"] }, NOW)).toEqual(FORBIDDEN);
      expect(decide(studio(["admin"], false), { action: "studio.call", roles: ["admin"] }, NOW)).toEqual(FORBIDDEN);
      expect(decide(studio([]), { action: "studio.call", roles: ["admin", "support", "finance"] }, NOW)).toEqual(
        FORBIDDEN,
      );
      expect(decide(owner, { action: "studio.call", roles: ["admin"] }, NOW)).toEqual(FORBIDDEN);
    });

    it("approves a correction someone else proposed, never one's own (FQ127)", () => {
      const approving = (authorId: string) => ({ action: "correction.approve", authorId }) as const;
      expect(decide(studio(["finance"]), approving("usr_other"), NOW)).toEqual(ALLOW);
      expect(decide(studio(["admin"]), approving("usr_staff"), NOW)).toEqual(FORBIDDEN);
      expect(decide(ben, approving("usr_other"), NOW)).toEqual(FORBIDDEN);
      expect(decide(GUEST, approving("usr_other"), NOW)).toEqual(UNAUTHENTICATED);
    });

    it("decides about money but for its buyer, and whoever holds a role at its shop now (FQ150)", () => {
      const deciding = (buyerId: string | null, merchantId: string | null, atShops: readonly StaffGrant[] = []) =>
        ({ action: "money.decide", money: { buyerId, merchantId }, atShops }) as const;
      const sale = deciding("usr_ben", BOUTIQUE);
      const working = (over: Partial<StaffGrant> = {}, merchantId = BOUTIQUE) =>
        deciding("usr_ben", BOUTIQUE, [grant({ merchantId, branchId: PISSY, roles: ["cashier"], ...over })]);
      const admin = studio(["admin"]);
      expect(decide(studio(["finance"]), sale, NOW)).toEqual(ALLOW);
      expect(decide(admin, deciding("usr_staff", BOUTIQUE), NOW)).toEqual(FORBIDDEN);
      expect(decide(admin, working(), NOW)).toEqual(FORBIDDEN);
      expect(decide(admin, working({ branchId: null, roles: ["owner"] }), NOW)).toEqual(FORBIDDEN);
      // Another shop's staff, a role that ended, was revoked or hasn't begun: none has a part in it.
      expect(decide(admin, working({}, WEND), NOW)).toEqual(ALLOW);
      for (const over of [{ endsAt: NOW_US }, { revokedAt: NOW_US }, { startsAt: NOW_US + 1n }])
        expect(decide(admin, working(over), NOW)).toEqual(ALLOW);
      expect(decide(admin, working({ endsAt: NOW_US + 1n }), NOW)).toEqual(FORBIDDEN);
      expect(decide(admin, deciding(null, null, working().atShops), NOW)).toEqual(ALLOW);
      expect(decide(owner, sale, NOW)).toEqual(FORBIDDEN);
      expect(decide(GUEST, sale, NOW)).toEqual(UNAUTHENTICATED);
    });

    it("says which part an operator has in some money: the purchase, before the shop", () => {
      const atShops = [grant({ merchantId: BOUTIQUE, branchId: GOUNGHIN, roles: ["manager"] })];
      const part = (buyerId: string, merchantId: string) =>
        partIn("usr_staff", { money: { buyerId, merchantId }, atShops }, NOW);
      expect(part("usr_staff", BOUTIQUE)).toBe("buyer");
      expect(part("usr_ben", BOUTIQUE)).toBe("shop");
      expect(part("usr_ben", WEND)).toBeNull();
    });

    it("opens any account but the operator's own (ADR-058); an access is its operator's alone, missing to another (T7)", () => {
      expect(decide(studio(["support"]), { action: "account.open", accountId: "usr_ben" }, NOW)).toEqual(ALLOW);
      expect(decide(studio(["admin"]), { action: "account.open", accountId: "usr_staff" }, NOW)).toEqual(FORBIDDEN);
      expect(decide(ben, { action: "account.open", accountId: "usr_ben" }, NOW)).toEqual(FORBIDDEN);
      expect(decide(GUEST, { action: "account.open", accountId: "usr_ben" }, NOW)).toEqual(UNAUTHENTICATED);
      expect(decide(studio(["support"]), { action: "account.access", operatorId: "usr_staff" }, NOW)).toEqual(ALLOW);
      expect(decide(studio(["support"]), { action: "account.access", operatorId: "usr_other" }, NOW)).toEqual(
        NOT_FOUND,
      );
      expect(decide(ben, { action: "account.access", operatorId: "usr_ben" }, NOW)).toEqual(FORBIDDEN);
    });

    it("keeps an access live from its opening to its hour, while its case hasn't been resolved since (ADR-058; T1)", () => {
      const facts = { openedAt: NOW_US, expiresAt: NOW_US + HOUR, caseState: "open", caseResolvedAt: null };
      expect(accessLive(facts, NOW)).toBe(true);
      expect(accessLive(facts, nowAt(NOW_US + HOUR - 1n))).toBe(true);
      expect(accessLive(facts, nowAt(NOW_US + HOUR))).toBe(false);
      expect(accessLive(facts, nowAt(NOW_US - 1n))).toBe(false);
      expect(accessLive({ ...facts, caseState: "resolved", caseResolvedAt: NOW_US + 1n }, NOW)).toBe(false);
      // Resolved after it opened, then appealed: the case waits again, the access stays ended.
      expect(accessLive({ ...facts, caseState: "appealed", caseResolvedAt: NOW_US }, NOW)).toBe(false);
      expect(accessLive({ ...facts, caseState: "appealed", caseResolvedAt: NOW_US + 5n }, nowAt(NOW_US + 9n))).toBe(
        false,
      );
      // Opened through a case already resolved and appealed: live until the appeal's answer resolves it.
      expect(accessLive({ ...facts, caseState: "appealed", caseResolvedAt: NOW_US - 1n }, NOW)).toBe(true);
    });

    it("gives a Studio session nothing in Espace Pro", () => {
      expect(decide(studio(["admin"]), { action: "merchant.read", merchantId: BOUTIQUE }, NOW)).toEqual(
        UNAUTHENTICATED,
      );
    });
  });
});
