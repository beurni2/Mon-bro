// The capabilities each role gives (spec §18; T20; FQ35), against the contract's own lists.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { STAFF_ROLES } from "./actor.ts";
import { CAPABILITIES, CAPABILITIES_BY_ROLE } from "./capabilities.ts";

// Through unknown: since Stage 2A some named enums hold numbers (AiThreshold), and these lists are strings.
const schemas = openapi.components.schemas as unknown as Record<string, { enum?: string[] }>;

describe("the capabilities", () => {
  it("are the contract's, in its order, and every role the contract names has its own", () => {
    expect(CAPABILITIES).toEqual(schemas["Capability"]?.enum);
    expect([...STAFF_ROLES]).toEqual(schemas["StaffRole"]?.enum);
    expect(Object.keys(CAPABILITIES_BY_ROLE).sort()).toEqual([...STAFF_ROLES].sort());
  });

  it("match the fixtures' grants: the owner all, a cashier confirm_pickups, a sales clerk answer_requests and confirm_prices", () => {
    expect(CAPABILITIES_BY_ROLE.owner).toEqual(CAPABILITIES);
    expect(CAPABILITIES_BY_ROLE.cashier).toEqual(["confirm_pickups"]);
    expect(CAPABILITIES_BY_ROLE.sales_clerk).toEqual(["answer_requests", "confirm_prices"]);
    expect(CAPABILITIES_BY_ROLE.finance).toEqual(["view_settlements"]);
  });

  it("leave staff to the owner alone", () => {
    for (const role of STAFF_ROLES) {
      expect(CAPABILITIES_BY_ROLE[role].includes("manage_staff")).toBe(role === "owner");
    }
  });
});
