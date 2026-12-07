// The projections (T9): only the whitelisted fields go out, nested ones by their own list.
import { describe, expect, it } from "vitest";
import { project } from "./projections.ts";

describe("project", () => {
  it("copies only the fields the audience's whitelist names", () => {
    expect(
      project("everyone", "Health", { status: "ok", server_time: "2026-12-02T08:40:00.000Z", phone: "+22600000001" }),
    ).toEqual({
      status: "ok",
      server_time: "2026-12-02T08:40:00.000Z",
    });
  });

  it("refuses a schema the audience has no list for", () => {
    expect(() => project("everyone", "Me", { id: "usr_x" })).toThrow(/no whitelist for Me/u);
    expect(() => project("self", "StudioOverview", { server_time: "x" })).toThrow(/no whitelist for StudioOverview/u);
  });

  it("refuses an object or a list where the whitelist names a plain value, which would go out whole", () => {
    expect(() => project("everyone", "Health", { status: { phone: "+22600000001" } })).toThrow(/doesn't name/u);
    expect(() => project("everyone", "Health", { status: ["ok"] })).toThrow(/doesn't name/u);
    expect(() => project("self", "Me", { interest_category_ids: [{ phone: "+22600000001" }] })).toThrow(
      /doesn't name/u,
    );
  });

  it("projects a nested object and a list of them by their own whitelists", () => {
    const me = project("self", "Me", {
      id: "usr_a",
      phone_e164: "+22600000001",
      locality: { id: "loc_a", name: "Ouagadougou", time_zone: "Africa/Ouagadougou" },
      zones: [{ id: "zon_a", name: "Gounghin", locality_id: "loc_a" }],
      interest_category_ids: [],
      profile_complete: false,
    });
    expect(me).toEqual({
      id: "usr_a",
      locality: { id: "loc_a", name: "Ouagadougou" },
      zones: [{ id: "zon_a", name: "Gounghin" }],
      interest_category_ids: [],
      profile_complete: false,
    });
    const signedIn = project("self", "SignedIn", {
      step: "signed_in",
      session: { access_token: "a", user_id: "usr_a" },
    });
    expect(signedIn).toEqual({ step: "signed_in", session: { access_token: "a" } });
    expect(() => project("self", "Me", { zones: { id: "zon_a" } })).toThrow(/isn't a list/u);
    expect(() => project("self", "Me", { locality: "loc_a" })).toThrow(/isn't an object/u);
  });
});
