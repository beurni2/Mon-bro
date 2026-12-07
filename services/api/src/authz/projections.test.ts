// The projections (T9): only the whitelisted fields go out, each a plain value.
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
  });

  it("refuses a whitelisted field that holds an object or a list, which would go out whole", () => {
    expect(() => project("everyone", "Health", { status: { phone: "+22600000001" } })).toThrow(/holds an object/u);
    expect(() => project("everyone", "Health", { status: ["ok"] })).toThrow(/holds an object/u);
  });
});
