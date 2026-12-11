// The projections (T9): only the whitelisted fields go out, nested ones by their own list.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { project, UNIONS, WHITELISTS } from "./projections.ts";

const schemas = openapi.components.schemas as Record<
  string,
  { properties?: Record<string, unknown>; discriminator?: { propertyName: string; mapping: Record<string, string> } }
>;
const fieldsOf = (entries: readonly string[] | undefined) => (entries ?? []).map((entry) => entry.split(/[:[]/u)[0]);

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

describe("the storefront's preview (W03; T9, T16)", () => {
  it("carries exactly the public storefront's fields, so the owner sees what a guest will", () => {
    const storefront = WHITELISTS.storefront;
    expect(fieldsOf(storefront["PublicStorefront"]).sort()).toEqual(
      Object.keys(schemas["PublicStorefront"]?.properties ?? {}).sort(),
    );
    expect(fieldsOf(storefront["StorefrontPhoto"]).sort()).toEqual(
      Object.keys(schemas["StorefrontPhoto"]?.properties ?? {}).sort(),
    );
    expect(storefront["StorefrontPreview"]).toEqual(["storefront:PublicStorefront", "published", "server_time"]);
  });

  it("keeps the owner's record, and Studio's reasons in it, out of a branch's answer and the storefront", () => {
    for (const audience of ["branch", "storefront"] as const) {
      expect(() => project(audience, "Merchant", { id: "mer_a" })).toThrow(/no whitelist/u);
      expect(WHITELISTS[audience]["Verification"]).toBeUndefined();
    }
    expect(() => project("storefront", "Branch", { id: "brn_a" })).toThrow(/no whitelist/u);
    expect(() => project("owner", "Branch", { id: "brn_a" })).toThrow(/no whitelist/u);
  });

  it("drops a merchant's or branch's own id, a number or a member of staff put beside it", () => {
    const preview = project("storefront", "StorefrontPreview", {
      storefront: {
        public_id: "bq_a",
        id: "brn_a",
        merchant_id: "mer_a",
        business_name: "Maison Awa",
        business_phone_e164: "+22670123456",
        staff: [{ name: "Awa" }],
        name: "Maison Awa",
        locality: { id: "loc_a", name: "Ouagadougou", active: true },
        zone: { id: "zon_a", name: "Gounghin", active: true },
        address: "Rue 12",
        hours: [{ day: "monday", opens: "08:00", closes: "19:00", note: "x" }],
        photos: [{ id: "pho_a", url: "https://example.test/a.jpg", width: 4, height: 3 }],
        category_ids: ["cat_a"],
        standing: "verified",
      },
      published: false,
      server_time: "2026-12-02T08:40:00.000Z",
      verification_reason: "Pièce illisible",
    });
    expect(preview).toEqual({
      storefront: {
        public_id: "bq_a",
        business_name: "Maison Awa",
        name: "Maison Awa",
        locality: { id: "loc_a", name: "Ouagadougou" },
        zone: { id: "zon_a", name: "Gounghin" },
        address: "Rue 12",
        hours: [{ day: "monday", opens: "08:00", closes: "19:00" }],
        photos: [{ url: "https://example.test/a.jpg", width: 4, height: 3 }],
        category_ids: ["cat_a"],
        standing: "verified",
      },
      published: false,
      server_time: "2026-12-02T08:40:00.000Z",
    });
  });
});

describe("a tagged union (T9; cat §3.1's attributes)", () => {
  const choice = {
    type: "choice",
    key: "resolution",
    label: "Résolution",
    required: false,
    on_card: true,
    comparison: "equal",
    choices: [{ value: "hd", label: "HD", note: "planted" }],
  };
  const number = {
    type: "number",
    key: "ecran_pouces",
    label: "Écran",
    required: true,
    on_card: true,
    comparison: "at_least",
    unit: "pouces",
  };
  const boolean = { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" };

  it("projects each value by its member's own list, chosen by its tag", () => {
    const schema = project("everyone", "CategorySchema", {
      category_id: "cat_a",
      version: 2,
      attributes: [
        { ...choice, unit: "px" },
        { ...number, choices: [{ value: "x", label: "y" }] },
        { ...boolean, unit: "x", draft: true },
      ],
      draft: { number: 3 },
    });
    expect(schema).toEqual({
      category_id: "cat_a",
      version: 2,
      attributes: [{ ...choice, choices: [{ value: "hd", label: "HD" }] }, number, boolean],
    });
  });

  it("refuses a value whose tag isn't one of the union's", () => {
    for (const attribute of [{ ...boolean, type: "text" }, { ...boolean, type: "constructor" }, { key: "wifi" }]) {
      expect(() => project("everyone", "CategorySchema", { attributes: [attribute] })).toThrow(/no member/u);
    }
  });

  it("agrees with the contract's discriminators, and names every union a whitelist carries", () => {
    for (const [name, union] of Object.entries(UNIONS)) {
      const declared = schemas[name]?.discriminator;
      expect(declared?.propertyName).toBe(union.key);
      expect(declared?.mapping).toEqual(
        Object.fromEntries(
          Object.entries(union.members).map(([tag, member]) => [tag, `#/components/schemas/${member}`]),
        ),
      );
    }
    for (const lists of Object.values(WHITELISTS)) {
      for (const entries of Object.values(lists)) {
        for (const entry of entries) {
          const nested = /^[a-z_]+:([A-Za-z.]+)/u.exec(entry)?.[1];
          if (nested !== undefined && schemas[nested]?.discriminator !== undefined)
            expect(UNIONS[nested]).toBeDefined();
        }
      }
    }
  });
});
