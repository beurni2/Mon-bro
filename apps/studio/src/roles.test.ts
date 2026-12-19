// Studio's role map against the contract (spec §32): each Studio operation Studio calls names the
// same roles as the contract's `studioRoles`, so a role changed there fails here first.
import { OPERATIONS } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { allows, roleNames, OPERATION_ROLES, settingsPage, type StudioOperation } from "./roles.ts";

describe("Studio's role map", () => {
  for (const [id, roles] of Object.entries(OPERATION_ROLES)) {
    it(`names the contract's roles for ${id}`, () => {
      const operation = OPERATIONS.find((op) => op.id === id);
      expect(operation, `${id} is in the contract`).toBeDefined();
      expect([...roles].sort()).toEqual([...(operation?.studioRoles ?? [])].sort());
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

  it("opens Paramètres on the first of its pages the viewer may read", () => {
    expect(settingsPage(["admin"])).toBe("/parametres/interrupteurs");
    expect(settingsPage(["admin", "finance"])).toBe("/parametres/interrupteurs");
    expect(settingsPage(["finance"])).toBe("/parametres/ia/budget");
    expect(settingsPage(["finance", "support"])).toBe("/parametres/ia/budget");
    // None of them: the switches, whose page answers for its own roles.
    expect(settingsPage(["support"])).toBe("/parametres/interrupteurs");
    expect(settingsPage(null)).toBe("/parametres/interrupteurs");
  });

  it("names the roles in French, all of them or either", () => {
    expect(roleNames(["admin", "finance"])).toBe("Administration et Finances");
    expect(roleNames(["admin", "support"], "either")).toBe("Administration ou Support");
    expect(roleNames(["admin"], "either")).toBe("Administration");
  });
});
