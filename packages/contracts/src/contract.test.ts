// The contract's own tests (docs/plans/stage-0-contract.md, "Tests first"): the document is the one
// the schemas write now, every operation keeps the rules every endpoint keeps (spec §28; T7, T54),
// every example matches its schema and names nothing the document doesn't, and no answer carries a
// field outside the projection rules (T9, T13, T14).
import { readFileSync } from "node:fs";

import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";

import { buildDocument, errorsOf, type Json, type JsonObject } from "./document.ts";
import { ApiError, ERROR_CODES, ERRORS, messageOf, statusOf } from "./errors.ts";
import { errorExample, SUCCESS_EXAMPLES } from "./fixtures/examples.ts";
import { pathParameters, type StudioRoleName } from "./operation.ts";
import { OPERATIONS } from "./operations/index.ts";
import { metaOf, namedSchemas } from "./registry.ts";
import { renderOpenApi } from "./render.ts";
import { CodeRequest, MeChange, MyZonesChange, SecondFactorEnrollmentRequest } from "./schemas/identity.ts";
import { OpeningHoursInput, StaffGrantCreate } from "./schemas/pro.ts";
import { BranchProductChanges, BranchProductRegistration } from "./schemas/assortment.ts";
import { StockMovementCreate } from "./schemas/stock.ts";
import { CatalogVariantCreate, CatalogVersionChange } from "./schemas/studio-catalog.ts";
import { StudioRole } from "./schemas/studio.ts";
import { unknownKeys } from "./strict.ts";
import strings from "../strings/shared.errors.json" with { type: "json" };

const document = buildDocument();
const schemas = (document.components as JsonObject).schemas as JsonObject;
const paths = document.paths as Record<string, Record<string, JsonObject>>;

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function operationOf(path: string, method: string): JsonObject {
  const operation = paths[path]?.[method];
  if (!operation) throw new Error(`${method} ${path} isn't in the document`);
  return operation;
}

function refName(node: Json | undefined): string | undefined {
  return isObject(node) && typeof node.$ref === "string" ? node.$ref.split("/").pop() : undefined;
}

/** Every property under a schema, as "<nearest named schema>.<property>", following references once each. */
function properties(start: Json, seen = new Set<string>()): string[] {
  const out: string[] = [];
  const walk = (node: Json | undefined, owner: string): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, owner);
      return;
    }
    if (!isObject(node)) return;
    const name = refName(node);
    if (name !== undefined) {
      if (seen.has(name)) return;
      seen.add(name);
      walk(schemas[name], name);
      return;
    }
    if (isObject(node.properties)) {
      for (const [key, child] of Object.entries(node.properties)) {
        out.push(`${owner}.${key}`);
        walk(child, owner);
      }
    }
    walk(node.items, owner);
    walk(node.oneOf, owner);
    walk(node.anyOf, owner);
    if (isObject(node.additionalProperties)) walk(node.additionalProperties, owner);
  };
  walk(start, refName(start) ?? "(inline)");
  return out;
}

describe("the document", () => {
  it("is OpenAPI 3.1, and openapi.json is what the schemas write now", () => {
    expect(document.openapi).toBe("3.1.0");
    const file = readFileSync(new URL("../openapi.json", import.meta.url), "utf8");
    expect(file === renderOpenApi(), "run `pnpm --filter @monbro/contracts openapi:write`").toBe(true);
  });

  it("has every operation once, by id and by method and path", () => {
    const ids = OPERATIONS.map((op) => op.id);
    expect(new Set(ids).size).toBe(ids.length);
    const routes = OPERATIONS.map((op) => `${op.method} ${op.path}`);
    expect(new Set(routes).size).toBe(routes.length);
    expect(OPERATIONS.length).toBe(88);
  });

  it("names every schema it lists from some operation, so none is left over", () => {
    const used = new Set<string>();
    for (const op of OPERATIONS) {
      for (const schema of [op.body, "json" in op.ok ? op.ok.json : undefined, op.query]) {
        const name = metaOf(schema)?.id;
        if (name !== undefined) used.add(name);
        const seen = new Set<string>(name === undefined ? [] : [name]);
        properties(
          name === undefined ? (JSON.parse(JSON.stringify(schema ?? null)) as Json) : (schemas[name] ?? null),
          seen,
        );
        for (const reached of seen) used.add(reached);
      }
    }
    properties({ $ref: "#/components/schemas/Error" }, used);
    expect([...namedSchemas().keys()].filter((name) => !used.has(name))).toEqual([]);
  });
});

describe("every operation", () => {
  for (const op of OPERATIONS) {
    describe(`${op.method.toUpperCase()} ${op.path}`, () => {
      const operation = operationOf(op.path, op.method);
      const parameters = (operation.parameters as JsonObject[]).map((p) =>
        typeof p.$ref === "string" ? p.$ref : `${JSON.stringify(p.in)}:${JSON.stringify(p.name)}`,
      );
      const responses = operation.responses as Record<string, JsonObject>;

      it("declares each path parameter", () => {
        for (const name of pathParameters(op.path)) expect(parameters).toContain(`"path":${JSON.stringify(name)}`);
      });

      it("is public only where a guest or a sign-in step needs it", () => {
        if (op.public) expect(operation.security).toEqual([]);
        else expect(operation.security).toBeUndefined();
        if (op.public) expect(op.path.startsWith("/v1/studio/") || op.path.startsWith("/v1/me")).toBe(false);
      });

      it("takes an Idempotency-Key when a retry must get the first answer back, and If-Match when it changes a versioned record (T54)", () => {
        if (op.idempotent) expect(parameters).toContain("#/components/parameters/IdempotencyKey");
        else expect(parameters).not.toContain("#/components/parameters/IdempotencyKey");
        if (op.versioned) expect(parameters).toContain("#/components/parameters/IfMatch");
        else expect(parameters).not.toContain("#/components/parameters/IfMatch");
        // A 201 creates something, under an Idempotency-Key; only a POST does. A POST that only
        // issues something nothing keeps (a document's read URL) answers 200, without one.
        expect(op.ok.status === 201).toBe(op.idempotent === true);
        if (op.idempotent) expect(op.method).toBe("post");
        // PATCH and PUT change a versioned record.
        if (op.method === "patch" || op.method === "put") expect(op.versioned).toBe(true);
        if (op.method === "get") expect(op.idempotent ?? op.versioned).toBeUndefined();
      });

      it("refuses unknown fields in its body, at every depth", () => {
        if (!op.body) return;
        const open: string[] = [];
        const seen = new Set<string>();
        const walk = (node: Json | undefined, where: string): void => {
          if (Array.isArray(node)) {
            node.forEach((item) => {
              walk(item, where);
            });
            return;
          }
          if (!isObject(node)) return;
          const name = refName(node);
          if (name !== undefined) {
            if (!seen.has(name)) {
              seen.add(name);
              walk(schemas[name], name);
            }
            return;
          }
          if (node.type === "object" && node.additionalProperties !== false) open.push(where);
          if (isObject(node.properties))
            for (const [key, child] of Object.entries(node.properties)) walk(child, `${where}.${key}`);
          walk(node.items, where);
          walk(node.oneOf, where);
        };
        walk({ $ref: `#/components/schemas/${metaOf(op.body)?.id ?? ""}` }, "body");
        expect(open).toEqual([]);
      });

      it("names its Studio roles if it's Studio's, and only then (spec §32)", () => {
        const studio = op.path.startsWith("/v1/studio/");
        expect(op.studioRoles !== undefined).toBe(studio);
        expect(operation["x-studio-roles"]).toEqual(op.studioRoles === undefined ? undefined : [...op.studioRoles]);
        if (op.studioRoles) {
          expect(op.studioRoles.length).toBeGreaterThan(0);
          expect(new Set(op.studioRoles).size).toBe(op.studioRoles.length);
        }
      });

      it("has a success example for each answer with a body, each valid and naming nothing the document doesn't", () => {
        if (!("json" in op.ok)) {
          expect(SUCCESS_EXAMPLES[op.id]).toBeUndefined();
          return;
        }
        const examples = SUCCESS_EXAMPLES[op.id] ?? {};
        expect(Object.keys(examples).length).toBeGreaterThan(0);
        const check = Schema.Compile(op.ok.json);
        const name = metaOf(op.ok.json)?.id ?? "";
        for (const [key, example] of Object.entries(examples)) {
          expect(check.Check(example.value), `${op.id}/${key}: ${JSON.stringify(check.Errors(example.value))}`).toBe(
            true,
          );
          expect(unknownKeys(document, { $ref: `#/components/schemas/${name}` }, example.value)).toEqual([]);
        }
      });

      it("lists every error it can return under its status, each with its example, and says no-store on every answer", () => {
        for (const code of errorsOf(op)) {
          const response = responses[String(statusOf(code))];
          expect(response, code).toBeDefined();
          const content = (response?.content as JsonObject)["application/json"] as JsonObject;
          expect((content.examples as JsonObject)[code]).toEqual({ $ref: `#/components/examples/${code}` });
        }
        for (const response of Object.values(responses)) {
          expect((response.headers as JsonObject)["Cache-Control"]).toEqual({
            $ref: "#/components/headers/CacheControl",
          });
        }
        expect(Object.keys(responses).every((status) => /^[2-5][0-9]{2}$/u.test(status))).toBe(true);
      });
    });
  }
});

describe("the answers", () => {
  it("never reach a closed object, so a client takes a field added later (ADR-031)", () => {
    const closed: string[] = [];
    const seen = new Set<string>();
    const walk = (node: Json | undefined, where: string): void => {
      if (Array.isArray(node)) {
        for (const item of node) walk(item, where);
        return;
      }
      if (!isObject(node)) return;
      const name = refName(node);
      if (name !== undefined) {
        if (!seen.has(name)) {
          seen.add(name);
          walk(schemas[name], name);
        }
        return;
      }
      if (node.additionalProperties === false) closed.push(where);
      if (isObject(node.properties))
        for (const [key, child] of Object.entries(node.properties)) walk(child, `${where}.${key}`);
      walk(node.items, where);
      walk(node.oneOf, where);
      walk(node.anyOf, where);
    };
    for (const op of OPERATIONS)
      if ("json" in op.ok) walk({ $ref: `#/components/schemas/${metaOf(op.ok.json)?.id ?? ""}` }, op.id);
    walk({ $ref: "#/components/schemas/Error" }, "Error");
    expect(closed).toEqual([]);
  });

  it("show an invited person by the last two digits of their number only (T21)", () => {
    const invited: unknown[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const item of value) walk(item);
        return;
      }
      if (!isObject(value)) return;
      if (value.status === "invited" && isObject(value.member)) invited.push(value.member);
      for (const child of Object.values(value)) walk(child);
    };
    for (const examples of Object.values(SUCCESS_EXAMPLES))
      for (const example of Object.values(examples)) walk(example.value);
    expect(invited.length).toBeGreaterThan(0);
    for (const member of invited) expect(Object.keys(member as JsonObject)).toEqual(["phone_suffix"]);
  });
  it("show an enrolment secret that never outlasts the second factor's token", () => {
    const secret = SUCCESS_EXAMPLES.enrollSecondFactor?.secret?.value as JsonObject;
    expect(secret).toBeDefined();
    for (const name of ["second_factor", "second_factor_enrollment"]) {
      const step = SUCCESS_EXAMPLES.verifySignInCode?.[name]?.value as JsonObject;
      expect(step, name).toBeDefined();
      expect(Date.parse(secret.expires_at as string), name).toBeLessThanOrEqual(Date.parse(step.expires_at as string));
    }
  });
});

describe("Studio's roles", () => {
  it("are the ones StudioRole lists (spec §32)", () => {
    const roles: StudioRoleName[] = ["admin", "support", "finance"];
    expect((schemas.StudioRole as JsonObject).enum).toEqual(roles);
    expect(metaOf(StudioRole)?.id).toBe("StudioRole");
    const named = new Set(OPERATIONS.flatMap((op) => op.studioRoles ?? []));
    for (const role of named) expect(roles).toContain(role);
  });

  it("are promised at sign-in: the code checked first, FORBIDDEN with no account, the role checked again (spec §32; the API from slice 6)", () => {
    const request = OPERATIONS.find((op) => op.id === "requestSignInCode");
    const verify = OPERATIONS.find((op) => op.id === "verifySignInCode");
    expect(request?.description).toContain(
      "The answer is the same whether or not the number has an account or is Studio staff",
    );
    expect(verify && errorsOf(verify)).toContain("FORBIDDEN");
    expect(verify?.description).toMatch(
      /^The code is checked first, against the installation that asked for it, before the number's account or Studio role is looked up/u,
    );
    expect(verify?.description).toContain(
      "These answers, and RATE_LIMITED, are the same for every number, staff or not",
    );
    expect(verify?.description).toContain("answers FORBIDDEN, with no account and no session");
    for (const id of ["enrollSecondFactor", "verifySecondFactor"]) {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      expect(op && errorsOf(op), id).toContain("FORBIDDEN");
      expect(op?.description, id).toContain("only then is the Studio role checked again");
    }
    expect(Object.keys(SUCCESS_EXAMPLES.verifySignInCode ?? {})).toEqual([
      "signed_in",
      "second_factor",
      "second_factor_enrollment",
    ]);
  });
});

describe("the errors", () => {
  const compiled = Schema.Compile(ApiError);

  it("each has one safe French message in strings/shared.errors.json, and nothing else is there", () => {
    expect(Object.keys(strings.errors).sort()).toEqual([...ERROR_CODES].sort());
    for (const code of ERROR_CODES) expect(messageOf(code).length).toBeGreaterThan(0);
  });

  it("each example is a valid error body, with its message, naming nothing the document doesn't", () => {
    const examples = (document.components as JsonObject).examples as JsonObject;
    for (const code of ERROR_CODES) {
      const example = errorExample(code);
      expect(compiled.Check(example), code).toBe(true);
      expect(example.message).toBe(messageOf(code));
      expect(unknownKeys(document, { $ref: "#/components/schemas/Error" }, example)).toEqual([]);
      expect((examples[code] as JsonObject).value).toEqual(example);
    }
  });

  it("give each of a preview's refusals its own code, and keep STATE_CONFLICT for a record already decided (ux §27; T22, T44)", () => {
    const codes = (id: string): string[] => {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      if (!op) throw new Error(`${id} isn't declared`);
      return errorsOf(op);
    };
    const previews: Record<string, string[]> = {
      applyGeographyChange: ["PREVIEW_STALE"],
      previewVariantMerge: ["UNITS_COMMITTED"],
      mergeVariants: ["PREVIEW_STALE", "UNITS_COMMITTED"],
      previewFeatureSwitch: ["PAID_JOINS_LOCKED"],
      applyFeatureSwitch: ["PREVIEW_STALE", "PAID_JOINS_LOCKED"],
      archiveCatalogEntry: ["PREVIEW_STALE"],
    };
    for (const [id, expected] of Object.entries(previews)) {
      expect(codes(id), id).toEqual(expect.arrayContaining(expected));
      expect(codes(id), id).not.toContain("STATE_CONFLICT");
    }
    for (const id of ["decideCatalogProposal", "decideVerification"]) expect(codes(id), id).toContain("STATE_CONFLICT");
    // Only the six above use the three codes.
    const users = OPERATIONS.filter((op) =>
      errorsOf(op).some((code) => ["PREVIEW_STALE", "UNITS_COMMITTED", "PAID_JOINS_LOCKED"].includes(code)),
    ).map((op) => op.id);
    expect(users.sort()).toEqual(Object.keys(previews).sort());
  });

  it("use spec §28's statuses: 401, 403, 404, 409, 422 and 429", () => {
    expect(new Set(Object.values(ERRORS).map(([status]) => status))).toEqual(new Set([401, 403, 404, 409, 422, 429]));
    expect(statusOf("NOT_FOUND")).toBe(404);
    expect(statusOf("INVALID_REQUEST")).toBe(422);
    expect(statusOf("RATE_LIMITED")).toBe(429);
  });
});

describe("the projection rules (T9, T13, T14)", () => {
  // Every property any answer can carry, success or error.
  const answered = new Set<string>();
  for (const op of OPERATIONS)
    if ("json" in op.ok)
      for (const p of properties({ $ref: `#/components/schemas/${metaOf(op.ok.json)?.id ?? ""}` })) answered.add(p);
  for (const p of properties({ $ref: "#/components/schemas/Error" })) answered.add(p);
  const list = [...answered];

  it("carries no phone number but its last two digits", () => {
    expect(list.filter((p) => /phone/iu.test(p.split(".").pop() ?? "") && !p.endsWith("phone_suffix"))).toEqual([]);
  });

  it("carries no budget or price ceiling", () => {
    expect(list.filter((p) => /budget|max_total|ceiling|plafond/iu.test(p))).toEqual([]);
  });

  it("carries a URL only where the audience is the caller alone or the file is public", () => {
    const urls = list.filter((p) => /(?:^|_)(?:url|uri)$/iu.test(p.split(".").pop() ?? "")).sort();
    expect(urls).toEqual([
      "CatalogImageSize.url",
      "DocumentReadUrl.url",
      "ImageReadUrl.url",
      "PublicPhoto.url",
      "SecondFactorEnrollment.otpauth_uri",
      "StorefrontPhoto.url",
      "UploadTicket.upload_url",
    ]);
  });

  it("carries a token, a secret or a code only in the sign-in answers, and the error's own code", () => {
    const secret = list.filter((p) => /token|secret|password|otp|^code$|pin$/iu.test(p.split(".").pop() ?? "")).sort();
    expect(secret).toEqual([
      "Error.code",
      "SecondFactorEnrollment.otpauth_uri",
      "SecondFactorNeeded.second_factor_token",
      "Session.access_token",
      "Session.refresh_token",
    ]);
  });

  it("shows a branch to guests only through the public storefront's own fields, at every depth (W03; T9, T16)", () => {
    // Every field under PublicStorefront, its nested schemas included, so nothing added to a shared
    // schema (a zone, the hours) reaches guests unseen.
    expect(properties({ $ref: "#/components/schemas/PublicStorefront" }).sort()).toEqual(
      [
        "PublicStorefront.public_id",
        "PublicStorefront.business_name",
        "PublicStorefront.name",
        "PublicStorefront.locality",
        "LocalityRef.id",
        "LocalityRef.name",
        "PublicStorefront.zone",
        "ZoneRef.id",
        "ZoneRef.name",
        "PublicStorefront.address",
        "PublicStorefront.landmark",
        "PublicStorefront.hours",
        "OpeningHours.day",
        "OpeningHours.opens",
        "OpeningHours.closes",
        "PublicStorefront.photos",
        "StorefrontPhoto.url",
        "StorefrontPhoto.width",
        "StorefrontPhoto.height",
        "PublicStorefront.category_ids",
        "PublicStorefront.standing",
      ].sort(),
    );
    const preview = properties({ $ref: "#/components/schemas/StorefrontPreview" });
    expect(preview.filter((p) => p.startsWith("StorefrontPreview."))).toEqual([
      "StorefrontPreview.storefront",
      "StorefrontPreview.published",
      "StorefrontPreview.server_time",
    ]);
    const standing = ((schemas.PublicStorefront as JsonObject).properties as JsonObject).standing as JsonObject;
    expect(standing.enum).toEqual(["verified", "restricted", "closed"]);
  });

  it("keeps a buyer's archived zones beside their open ones, not on the shared ZoneRef (spec §2, A14)", () => {
    const me = schemas.Me as JsonObject;
    const fields = me.properties as JsonObject;
    for (const field of ["zones", "archived_zones"]) {
      expect(refName((fields[field] as JsonObject).items as Json), field).toBe("ZoneRef");
      expect(me.required, field).toContain(field);
    }
    expect(Object.keys((schemas.ZoneRef as JsonObject).properties as JsonObject)).toEqual(["id", "name"]);
  });

  it("names each switch's scope for Studio, and the API's environment on the overview (S14; T44)", () => {
    for (const name of ["FeatureSwitch", "FeatureSwitchPreview", "FeatureSwitchChange"]) {
      expect((schemas[name] as JsonObject).required, name).toContain("scope_name");
      const zone = ((schemas[name] as JsonObject).properties as JsonObject).scope_zone as JsonObject;
      expect(refName(zone), name).toBe("ZoneRef");
      expect((schemas[name] as JsonObject).required, name).not.toContain("scope_zone");
    }
    const environment = ((schemas.StudioOverview as JsonObject).properties as JsonObject).environment as JsonObject;
    expect(environment.enum).toEqual(["dev", "prod"]);
    expect((schemas.StudioOverview as JsonObject).required).toContain("environment");
  });

  it("shows the catalog to everyone only as published, with no draft, operator, rights record or alias (cat §13.1; T64, T71)", () => {
    for (const schema of ["CatalogEntry", "CatalogEntryPage", "CategorySchema", "ShopTypeList", "CatalogCounts"]) {
      const fields = properties({ $ref: `#/components/schemas/${schema}` });
      expect(
        fields.filter((p) => /operator|_by$|rights|source|alias|draft|review|checksum|reason/iu.test(p)),
        schema,
      ).toEqual([]);
    }
    const status = ((schemas.CatalogEntry as JsonObject).properties as JsonObject).status as JsonObject;
    expect(status.enum).toEqual(["published", "archived"]);
    const kind = ((schemas.CatalogImage as JsonObject).properties as JsonObject).kind as JsonObject;
    expect(kind.enum).toEqual(["exact", "representative"]);
  });

  it("counts registrations without naming a shop, a branch, a price, stock or a quote (ai §7.3; T73)", () => {
    expect(properties({ $ref: "#/components/schemas/CatalogCounts" }).sort()).toEqual(
      [
        "CatalogCounts.items",
        "CatalogCount.entry_id",
        "CatalogCount.registrations",
        "CatalogCounts.server_time",
      ].sort(),
    );
    const counts = OPERATIONS.find((op) => op.id === "countCatalogRegistrations");
    expect(counts?.public).toBeUndefined();
    expect(counts?.method).toBe("post");
  });

  it("carries no document's contents or storage path", () => {
    expect(list.filter((p) => /(?:storage|bucket|object|path|contents|bytes)$/iu.test(p))).toEqual([]);
  });
});

describe("the request schemas", () => {
  const code = Schema.Compile(CodeRequest);
  const zonesChange = Schema.Compile(MyZonesChange);
  const meChange = Schema.Compile(MeChange);
  const hours = Schema.Compile(OpeningHoursInput);
  const movement = Schema.Compile(StockMovementCreate);
  const invite = Schema.Compile(StaffGrantCreate);

  it("take a Burkina Faso number in E.164 only", () => {
    const installation_id = "6f1c2b9e-8a4d-4c3e-9b7a-2d5e8f0a1b3c";
    expect(code.Check({ phone: "+22600000001", installation_id })).toBe(true);
    for (const phone of ["22600000001", "+2260000000", "+225000000001", "+226 00 00 00 01", "+226000000011"]) {
      expect(code.Check({ phone, installation_id }), phone).toBe(false);
    }
    expect(code.Check({ phone: "+22600000001", installation_id, channel: "sms" })).toBe(false);
  });

  it("take a code request only with the installation it's bound to (T21)", () => {
    expect(code.Check({ phone: "+22600000001" })).toBe(false);
    expect(code.Check({ phone: "+22600000001", installation_id: "not-a-uuid" })).toBe(false);
    expect(
      code.Check({ phone: "+22600000001", installation_id: "6f1c2b9e-8a4d-4c3e-9b7a-2d5e8f0a1b3c", client: "studio" }),
    ).toBe(false);
    expect((schemas.CodeRequest as JsonObject).required).toContain("installation_id");
  });

  it("take the second factor's token only with the installation that verified the code (T21)", () => {
    const enrol = Schema.Compile(SecondFactorEnrollmentRequest);
    expect(enrol.Check({ second_factor_token: "t", installation_id: "6f1c2b9e-8a4d-4c3e-9b7a-2d5e8f0a1b3c" })).toBe(
      true,
    );
    expect(enrol.Check({ second_factor_token: "t" })).toBe(false);
    expect(enrol.Check({ second_factor_token: "t", installation_id: "not-a-uuid" })).toBe(false);
    expect((schemas.SecondFactorEnrollmentRequest as JsonObject).required).toContain("installation_id");
  });

  it("take Mes zones as at least one distinct zone (spec §28)", () => {
    expect(zonesChange.Check({ locality_id: "loc_ouagadougou", zone_ids: ["zone_gounghin", "zone_pissy"] })).toBe(true);
    expect(zonesChange.Check({ locality_id: "loc_ouagadougou", zone_ids: [] })).toBe(false);
    expect(zonesChange.Check({ locality_id: "loc_ouagadougou", zone_ids: ["zone_pissy", "zone_pissy"] })).toBe(false);
  });

  it("refuse an empty change, and a name with a space at either end or on two lines", () => {
    expect(meChange.Check({ display_name: "Ben" })).toBe(true);
    expect(meChange.Check({ display_name: "Ben Ouédraogo" })).toBe(true);
    expect(meChange.Check({})).toBe(false);
    expect(meChange.Check({ display_name: " Ben" })).toBe(false);
    expect(meChange.Check({ display_name: "Ben " })).toBe(false);
    expect(meChange.Check({ display_name: "Ben\nOuédraogo" })).toBe(false);
    expect(meChange.Check({ display_name: "Ben\u2028Ouédraogo" })).toBe(false);
  });

  it("take opening hours as a weekday and two times of day", () => {
    expect(hours.Check({ day: "friday", opens: "08:00", closes: "12:30" })).toBe(true);
    expect(hours.Check({ day: "friday", opens: "08:00", closes: "24:00" })).toBe(false);
    expect(hours.Check({ day: "vendredi", opens: "08:00", closes: "12:30" })).toBe(false);
  });

  it("take a stock movement by its reason, in whole units, and a discrepancy only with its note (spec §9)", () => {
    expect(movement.Check({ reason: "received", variant_id: "var_smart_tv_43", quantity: 10 })).toBe(true);
    expect(
      movement.Check({ reason: "received", variant_id: "var_smart_tv_43", quantity: 10, expected_version: 12 }),
    ).toBe(true);
    expect(movement.Check({ reason: "received", variant_id: "var_smart_tv_43", quantity: 0 })).toBe(false);
    expect(movement.Check({ reason: "received", variant_id: "var_smart_tv_43", quantity: 1.5 })).toBe(false);
    expect(movement.Check({ reason: "count", variant_id: "var_smart_tv_43", quantity: 3 })).toBe(false);
    expect(movement.Check({ reason: "discrepancy", variant_id: "var_smart_tv_43", quantity: 1 })).toBe(false);
    expect(
      movement.Check({ reason: "discrepancy", variant_id: "var_smart_tv_43", quantity: 1, note: "Écran cassé" }),
    ).toBe(true);
    expect(movement.Check({ reason: "transfer", variant_id: "var_smart_tv_43", quantity: 1 })).toBe(false);
    expect(movement.Check({ reason: "merge_in", variant_id: "var_smart_tv_43", quantity: 1 })).toBe(false);
    expect(
      movement.Check({
        reason: "discrepancy",
        variant_id: "var_smart_tv_43",
        quantity: 1,
        note: "Carton ouvert.\nÉcran cassé.",
      }),
    ).toBe(true);
  });

  it("take a count only with the version it started from, so it never overwrites a movement it didn't see (T22)", () => {
    expect(
      movement.Check({ reason: "count", variant_id: "var_smart_tv_43", counted_on_hand: 0, expected_version: 12 }),
    ).toBe(true);
    expect(movement.Check({ reason: "count", variant_id: "var_smart_tv_43", counted_on_hand: 0 })).toBe(false);
    expect(
      movement.Check({ reason: "count", variant_id: "var_smart_tv_43", counted_on_hand: 0, expected_version: -1 }),
    ).toBe(false);
  });

  it("register products only explicitly, one to 100 rows, a variant in a condition (cat §5.2, §12.1)", () => {
    const register = Schema.Compile(BranchProductRegistration);
    const row = { variant_id: "var_ecranor_43ex1", condition: "new" };
    expect(register.Check({ selections: [row], confirmed: true })).toBe(true);
    expect(register.Check({ selections: [row], confirmed: false })).toBe(false);
    expect(register.Check({ selections: [row] })).toBe(false);
    expect(register.Check({ selections: [], confirmed: true })).toBe(false);
    expect(register.Check({ selections: Array.from({ length: 101 }, () => row), confirmed: true })).toBe(false);
    expect(register.Check({ selections: [{ ...row, condition: "refurbished" }], confirmed: true })).toBe(false);
    expect(register.Check({ selections: [{ family_id: "prd_smart_tv_43", condition: "new" }], confirmed: true })).toBe(
      false,
    );
    const change = Schema.Compile(BranchProductChanges);
    const pause = { action: "pause", registration_id: "bpr_1", expected_version: 1 };
    expect(change.Check({ changes: [pause], confirmed: true })).toBe(true);
    expect(change.Check({ changes: [{ ...pause, expected_version: undefined }], confirmed: true })).toBe(false);
    expect(
      change.Check({
        changes: [
          { action: "set_availability", registration_id: "bpr_1", expected_version: 1, availability: "unavailable" },
        ],
        confirmed: true,
      }),
    ).toBe(true);
  });

  it("take a variant with one or both conditions and attributes keyed as the schema keys them; a version change carries no pack, brand or model (T64)", () => {
    const create = Schema.Compile(CatalogVariantCreate);
    const variant = {
      family_id: "prd_smart_tv_43",
      title: "Écranor 43EX1 · 43 pouces",
      generic: false,
      pack: { count: 1 },
      attributes: [{ type: "number", key: "ecran_pouces", value: 43 }],
      conditions: ["new"],
    };
    expect(create.Check(variant)).toBe(true);
    expect(create.Check({ ...variant, conditions: [] })).toBe(false);
    expect(create.Check({ ...variant, conditions: ["new", "new"] })).toBe(false);
    expect(create.Check({ ...variant, attributes: [{ type: "number", key: "Écran", value: 43 }] })).toBe(false);
    expect(create.Check({ ...variant, attributes: [{ type: "boolean", key: "wifi", value: "oui" }] })).toBe(false);
    expect(create.Check({ ...variant, attributes: [{ key: "wifi", value: true }] })).toBe(false);
    const change = Schema.Compile(CatalogVersionChange);
    expect(change.Check({ aliases: ["télé 43"] })).toBe(true);
    expect(change.Check({})).toBe(false);
    for (const field of ["pack", "brand", "model"])
      expect(change.Check({ [field]: field === "pack" ? { count: 2 } : "Autre" }), field).toBe(false);
  });

  it("invite only to a role below owner, at one branch (spec §18)", () => {
    expect(invite.Check({ phone: "+22600000005", role: "cashier", branch_id: "br_boutique_awa_pissy" })).toBe(true);
    expect(invite.Check({ phone: "+22600000005", role: "owner", branch_id: "br_boutique_awa_pissy" })).toBe(false);
    expect(invite.Check({ phone: "+22600000005", role: "cashier" })).toBe(false);
  });
});
