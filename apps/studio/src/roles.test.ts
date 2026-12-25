// Studio's role map against the contract (spec §32): each Studio operation Studio calls names the
// same roles as the contract's `studioRoles`, so a role changed there fails here first.
import { OPERATIONS } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import {
  allows,
  knownRoles,
  operationRoles,
  operatorWords,
  roleNames,
  OPERATION_ROLES,
  type StudioOperation,
  type StudioRole,
} from "./roles.ts";

/** `api/st4-disputes` will open these to finance. Until Studio's map does too, the contract may name finance or not;
 * nothing else may differ. */
const OPENING: Partial<Record<StudioOperation, StudioRole>> = {
  listStudioSupportCases: "finance",
  getStudioSupportCase: "finance",
  updateStudioSupportCase: "finance",
};

describe("Studio's role map", () => {
  for (const [id, roles] of Object.entries(OPERATION_ROLES) as [StudioOperation, readonly StudioRole[]][]) {
    it(`names the contract's roles for ${id}`, () => {
      const operation = OPERATIONS.find((op) => op.id === id);
      expect(operation, `${id} is in the contract`).toBeDefined();
      const opening = OPENING[id];
      // Once the map names it, it leaves this list.
      if (opening !== undefined) expect(roles).not.toContain(opening);
      expect([...roles].sort()).toEqual((operation?.studioRoles ?? []).filter((role) => role !== opening).sort());
    });
  }

  it("allows an operation only to the roles that may call it", () => {
    expect(allows(["admin"], "previewGeographyChange")).toBe(true);
    expect(allows(["support"], "previewGeographyChange")).toBe(false);
    expect(allows(["support"], "listStudioLocalities")).toBe(true);
    expect(allows(["finance"], "listStudioLocalities")).toBe(false);
    expect(allows(["finance", "support"], "listGeographyChanges")).toBe(true);
  });

  it("allows nothing when the roles aren't known", () => {
    for (const id of Object.keys(OPERATION_ROLES) as StudioOperation[]) expect(allows(null, id)).toBe(false);
  });

  it("keeps only the roles its map names, for the browser", () => {
    expect(knownRoles(["admin", "finance"])).toEqual(["admin", "finance"]);
    expect(knownRoles(["support", "owner" as StudioRole])).toEqual(["support"]);
  });

  it("gives every role that may call one of several operations, each once", () => {
    expect(operationRoles(["getStudioAiModels", "getStudioAiBudget"])).toEqual(["admin", "finance"]);
    expect(operationRoles(["listStudioIndexingJobs"])).toEqual(["admin"]);
  });

  it("names the roles in French, all of them or either", () => {
    expect(roleNames(["admin", "finance"])).toBe("Administration et Finances");
    expect(roleNames(["admin", "support"], "either")).toBe("Administration ou Support");
    expect(roleNames(["admin"], "either")).toBe("Administration");
  });

  it("writes an operator with their roles, and the roles alone while the account has no name", () => {
    expect(operatorWords("Ben", ["admin"])).toBe("Ben · Administration");
    expect(operatorWords("Ben", ["admin", "finance"])).toBe("Ben · Administration et Finances");
    expect(operatorWords(null, ["admin"])).toBe("Administration");
  });
});
