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
import { AI_OPERATIONS } from "./operations/ai.ts";
import { OPERATIONS } from "./operations/index.ts";
import { SHOP_DETAILS_OPERATIONS } from "./operations/shop-details.ts";
import { SUPPORT_OPERATIONS } from "./operations/support.ts";
import { metaOf, namedSchemas } from "./registry.ts";
import { renderOpenApi } from "./render.ts";
import { CodeRequest, MeChange, MyZonesChange, SecondFactorEnrollmentRequest } from "./schemas/identity.ts";
import { OpeningHoursInput, StaffGrantCreate } from "./schemas/pro.ts";
import { BranchProductChanges, BranchProductRegistration } from "./schemas/assortment.ts";
import { BranchPresentationSave, BranchProductDetailsSave, ShopRecordingCreate } from "./schemas/shop-details.ts";
import {
  GuidanceMessageCreate,
  DailyPriceAnswer,
  DailyPriceGuidanceCreate,
  IntentGuidanceAnswer,
  OfferGuidanceAnswer,
  StudioIndexingRetry,
  VoiceRecordingCreate,
} from "./schemas/ai.ts";
import { CatalogCountsRequest, CatalogSuggestionAnswer, CatalogSuggestionCreate } from "./schemas/catalog.ts";
import { Redemption, ReservationCreate, ReviewCreate, ReviewResponseCreate } from "./schemas/counter.ts";
import {
  BuyerUploadCreate,
  ReportCreate,
  IntentChange,
  IntentCreate,
  OfferCreate,
  OfferRevise,
  ThreadMessageCreate,
} from "./schemas/intents.ts";
import { PriceAnswerCreate, PriceInquiryCountRequest, PriceInquiryCreate } from "./schemas/price-inquiries.ts";
import { BranchPriceConfirmation } from "./schemas/prices.ts";
import { FavouriteCreate, PriceAlertCreate, PriceAlertUpdate } from "./schemas/saved.ts";
import { StockMovementCreate } from "./schemas/stock.ts";
import {
  CatalogImageDecision,
  CatalogVariantCreate,
  CatalogVersionChange,
  CategorySchemaDraft,
} from "./schemas/studio-catalog.ts";
import { PriceCheckRecord } from "./schemas/studio-prices.ts";
import { StudioRole } from "./schemas/studio.ts";
import {
  StudioAccountAccessCreate,
  StudioAccountSearch,
  StudioIntentDismissal,
  StudioSupportCaseAction,
  StudioSupportCaseDecision,
  StudioSupportEvent,
  SupportCaseCreate,
  SupportCaseMessageCreate,
  SupportEvent,
} from "./schemas/support.ts";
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
    expect(OPERATIONS.length).toBe(356);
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
        // issues something nothing keeps (a document's read URL) answers 200, without one. Joining a
        // Plan d'offre alone answers 202 with a key: its payment has started, nothing is confirmed (spec §30; T34).
        expect(op.ok.status === 201 || op.id === "joinCampaign").toBe(op.idempotent === true);
        if (op.idempotent) expect(op.method).toBe("post");
        // A DELETE answers nothing, and sent again it finds nothing: it needs no key.
        if (op.method === "delete") expect(op.ok.status).toBe(204);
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

  it("add up in every example: an offer's or a reservation's total, a receipt's payments, nothing left to collect once handed over (spec §5, §14; T32)", () => {
    let checked = 0;
    // `paid` is whether the case around is about a payment (Stage 4): the only one with money paid online.
    const walk = (node: unknown, where: string, paid = false): void => {
      if (Array.isArray(node)) {
        node.forEach((item, index) => {
          walk(item, `${where}[${String(index)}]`, paid);
        });
        return;
      }
      if (!isObject(node)) return;
      const n = (key: string) => node[key] as number;
      if ("unit_price_xof" in node && "quantity" in node && Array.isArray(node.fees) && "total_xof" in node) {
        const fees = (node.fees as JsonObject[]).reduce((sum, fee) => sum + (fee.amount_xof as number), 0);
        expect(n("total_xof"), where).toBe(n("unit_price_xof") * n("quantity") + fees);
        checked += 1;
      }
      if ("paid_at_counter_xof" in node && "outstanding_xof" in node) {
        expect(n("total_xof"), where).toBe(n("paid_at_counter_xof") + n("paid_online_xof") + n("outstanding_xof"));
        checked += 1;
      }
      // A case's money (B30): a refund through Mon Bro only of what was paid online, and only a case
      // about a payment has any (T44). What was paid at the counter the shop holds.
      if ("refund_due_xof" in node) {
        expect(n("refund_due_xof"), where).toBeLessThanOrEqual(n("paid_online_xof"));
        if (!paid) expect([n("paid_online_xof"), n("refund_due_xof")], where).toEqual([0, 0]);
        checked += 1;
      }
      if (node.state === "collected" && "amount_due_xof" in node) {
        expect(n("amount_due_xof"), where).toBe(0);
        checked += 1;
      }
      const about = paid || node.kind === "payment_problem";
      for (const [key, child] of Object.entries(node)) walk(child, `${where}.${key}`, about);
    };
    for (const [id, examples] of Object.entries(SUCCESS_EXAMPLES))
      for (const [name, example] of Object.entries(examples)) walk(example.value, `${id}/${name}`);
    expect(checked).toBeGreaterThan(10);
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
  it("show every photograph of a product read alone, its main one first, or none at all (ADR-084)", () => {
    const photographed = (id: string, of: (value: JsonObject) => [images: unknown, main: unknown][]) => {
      let shown = 0;
      for (const [name, { value }] of Object.entries(SUCCESS_EXAMPLES[id] ?? {}))
        for (const [images, main] of of(value as JsonObject)) {
          expect((images as unknown[] | undefined)?.[0], `${id}/${name}`).toEqual(main);
          if (main !== undefined) shown += 1;
        }
      return shown;
    };
    const within = (value: unknown, ...path: string[]) =>
      path.reduce<unknown>((at, key) => (isObject(at) ? at[key] : undefined), value);
    expect(photographed("getCatalogEntry", (entry) => [[entry.images, entry.image]])).toBeGreaterThan(3);
    expect(
      photographed("previewCatalogPublish", ({ card }) => [[within(card, "images"), within(card, "image")]]),
    ).toBeGreaterThan(0);
    // No plan of the mock has a photograph (FQ19): the pages add theirs in their own tests.
    expect(photographed("getCampaign", ({ images, product }) => [[images, within(product, "variant", "image")]])).toBe(
      0,
    );
    expect(
      photographed("compareDailyPrices", ({ images, variant }) => [[images, within(variant, "image")]]),
    ).toBeGreaterThan(0);
    for (const id of ["getStudioCatalogEntry", "saveCatalogVersion"])
      expect(
        photographed(id, (entry) =>
          [entry.published, entry.draft].map((version) => [within(version, "images"), within(version, "image")]),
        ),
        id,
      ).toBeGreaterThan(0);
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
      previewFeatureSwitch: ["PAID_JOINS_LOCKED", "AI_LOCKED"],
      applyFeatureSwitch: ["PREVIEW_STALE", "PAID_JOINS_LOCKED", "AI_LOCKED"],
      archiveCatalogEntry: ["PREVIEW_STALE"],
      removeStudioIntent: ["PREVIEW_STALE"],
      stopDailyPack: ["PREVIEW_STALE"],
    };
    // These have both: a case about a shop's money and a correction are decided once, payouts are sent
    // once, and each exactly as shown (FQ124, FQ127, FQ128). A plan is published exactly as its shop read it, by a
    // shop that lacks nothing; it moves only to the address its shop read (FQ176), and Mon Bro cancels it for
    // no more than was read (FQ143; T54).
    const both = [
      ...["decideStudioCase", "sendStudioPayouts", "decideStudioCorrection"],
      ...["publishBranchCampaign", "confirmCampaignAddress", "decideStudioCampaign"],
    ];
    for (const id of both) expect(codes(id), id).toEqual(expect.arrayContaining(["PREVIEW_STALE", "STATE_CONFLICT"]));
    for (const [id, expected] of Object.entries(previews)) {
      expect(codes(id), id).toEqual(expect.arrayContaining(expected));
      expect(codes(id), id).not.toContain("STATE_CONFLICT");
    }
    for (const id of [
      "decideCatalogProposal",
      "decideVerification",
      "decideBranchCheck",
      "dismissStudioIntentReports",
      "decideStudioReviewReport",
      "decideStudioMessageReport",
      "decideStudioDetailsReport",
      "resolveStudioSupportCase",
    ])
      expect(codes(id), id).toContain("STATE_CONFLICT");
    // Only those above use the four codes.
    const users = OPERATIONS.filter((op) =>
      errorsOf(op).some((code) =>
        ["PREVIEW_STALE", "UNITS_COMMITTED", "PAID_JOINS_LOCKED", "AI_LOCKED"].includes(code),
      ),
    ).map((op) => op.id);
    expect(users.sort()).toEqual([...Object.keys(previews), ...both].sort());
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

  it("carries a budget or price ceiling only in the request's own projection, for its buyer (T8)", () => {
    expect(list.filter((p) => /budget|max_total|ceiling|plafond/iu.test(p))).toEqual([
      "Intent.max_total_xof",
      // Stage 2A: the buyer's budget as their own guidance session holds it (T8, T68).
      "IntentGuidanceTerms.max_total_xof",
    ]);
    const reachingOf = (property: string) =>
      OPERATIONS.filter(
        (op) =>
          "json" in op.ok &&
          properties({ $ref: `#/components/schemas/${metaOf(op.ok.json)?.id ?? ""}` }).includes(property),
      );
    // The operations whose answer reaches it are the buyer's own reads and writes of their request:
    // none of a shop, a guest or Studio.
    const reaching = reachingOf("Intent.max_total_xof");
    expect(reaching.map((op) => op.id).sort()).toEqual(
      ["closeIntent", "createIntent", "getIntent", "renewIntent", "updateIntent"].sort(),
    );
    for (const op of reaching) {
      expect(op.public, op.id).toBeUndefined();
      expect(op.studioRoles, op.id).toBeUndefined();
      expect(op.path, op.id).toMatch(/^\/v1\/intents(?:\/\{intent_id\}(?:\/(?:renewal|closure))?)?$/u);
    }
    // And the buyer's own guidance session, on its own paths: none of a shop's sessions, a guest's
    // or Studio's reaches it (T8, T66).
    const guiding = reachingOf("IntentGuidanceTerms.max_total_xof");
    expect(guiding.map((op) => op.id).sort()).toEqual(
      [
        "answerIntentGuidance",
        "createIntentGuidance",
        "discardIntentGuidance",
        "getIntentGuidance",
        "sendIntentGuidanceMessage",
      ].sort(),
    );
    for (const op of guiding) {
      expect(op.public, op.id).toBeUndefined();
      expect(op.studioRoles, op.id).toBeUndefined();
      expect(op.path, op.id).toMatch(
        /^\/v1\/intent-guidance(?:\/\{guidance_id\}(?:\/(?:messages|answers|discard))?)?$/u,
      );
    }
  });

  it("carries a URL only where the audience is the caller alone or the file is public", () => {
    const urls = list.filter((p) => /(?:^|_)(?:url|uri)$/iu.test(p.split(".").pop() ?? "")).sort();
    expect(urls).toEqual([
      // A shop's own photo of a product, signed for its branch's staff, short-lived (ADR-104; T14).
      "BranchProductPhoto.small_url",
      "BranchProductPhoto.url",
      "CatalogImageSize.url",
      "DocumentReadUrl.url",
      "ImageReadUrl.url",
      // Stage 6: the partner's page for one payment, for its buyer alone (T13, T34).
      "Payment.pay_url",
      // Signed for each reader after the authorization check, short-lived (T14): a request's photos
      // for its buyer and its eligible branches, an offer's photos for its buyer alone (T71).
      "PrivatePhoto.small_url",
      "PrivatePhoto.url",
      "PublicPhoto.url",
      "SecondFactorEnrollment.otpauth_uri",
      // A shop's recording, signed for whoever may read the details it's in, when they press it (ADR-092).
      "ShopRecordingLink.url",
      // Where a shop puts one, for whoever asked, in the answer that issued it (T15).
      "ShopRecordingTicket.upload_url",
      "StorefrontPhoto.small_url",
      "StorefrontPhoto.url",
      // Stage 4: a proof an operator attached to a case, signed for the operator who reads it (T14).
      "StudioProof.url",
      "UploadTicket.upload_url",
      // Stage 2A: a recording's signed upload URL, for its account alone, in the answer that issued it.
      "VoiceRecordingTicket.upload_url",
    ]);
    expect(
      OPERATIONS.filter((op) => "json" in op.ok && metaOf(op.ok.json)?.id === "ShopRecordingLink").map((op) => op.id),
    ).toEqual(["getStudioDetailsRecording", "getShopRecording"]);
    expect(
      OPERATIONS.filter((op) => "json" in op.ok && metaOf(op.ok.json)?.id === "VoiceRecordingTicket")
        .map((op) => op.id)
        .sort(),
    ).toEqual([
      "createDailyPriceGuidanceRecording",
      "createIntentGuidanceRecording",
      "createProductSelectionRecording",
    ]);
  });

  it("carries a token, a secret or a code only in the sign-in answers, the pickup code's own read, and the error's own code (T13)", () => {
    const secret = list.filter((p) => /token|secret|password|otp|^code$|pin$/iu.test(p.split(".").pop() ?? "")).sort();
    expect(secret).toEqual([
      "Error.code",
      // The buyer's pickup code, from its encrypted copy (spec §14; T13).
      "PickupCode.code",
      "SecondFactorEnrollment.otpauth_uri",
      "SecondFactorNeeded.second_factor_token",
      "Session.access_token",
      "Session.refresh_token",
      // Stage 2A: counts of a model's tokens in Studio's usage, whole numbers, never a credential.
      "StudioAiUsage.input_tokens",
      "StudioAiUsage.output_tokens",
    ]);
    const usage = ((schemas.StudioAiUsage as JsonObject).properties as JsonObject).rows as JsonObject;
    for (const field of ["input_tokens", "output_tokens"])
      expect(((usage.items as JsonObject).properties as JsonObject)[field], field).toEqual(
        expect.objectContaining({ type: "integer", minimum: 0 }),
      );
    // The pickup code reaches one answer: getPickupCode's, a signed-in read by a path under the
    // buyer's reservation, never a list, a command's answer (kept for its retries), a shop's or
    // Studio's (T13).
    const reaching = OPERATIONS.filter(
      (op) =>
        "json" in op.ok &&
        properties({ $ref: `#/components/schemas/${metaOf(op.ok.json)?.id ?? ""}` }).includes("PickupCode.code"),
    );
    expect(reaching.map((op) => op.id)).toEqual(["getPickupCode"]);
    const [pickup] = reaching;
    expect(pickup?.method).toBe("get");
    expect(pickup?.path).toBe("/v1/reservations/{reservation_id}/pickup-code");
    expect(pickup?.public).toBeUndefined();
    expect(pickup?.idempotent).toBeUndefined();
    // Nor by another name: no other answer field ends in "code" or takes six digits.
    const sixDigits: string[] = [];
    for (const [name, schema] of Object.entries(schemas))
      if (isObject(schema) && isObject(schema.properties))
        for (const [key, child] of Object.entries(schema.properties))
          if (isObject(child) && child.pattern === "^[0-9]{6}$") sixDigits.push(`${name}.${key}`);
    expect(sixDigits.filter((p) => list.includes(p))).toEqual(["PickupCode.code"]);
    expect(list.filter((p) => /code$/iu.test(p.split(".").pop() ?? "")).sort()).toEqual([
      "Error.code",
      // ISO 3166's "BF": public, a locality's country.
      "Locality.country_code",
      "PickupCode.code",
    ]);
    // And the mock's code, the only one any lane builds on, appears in getPickupCode's examples alone.
    for (const [id, examples] of Object.entries(SUCCESS_EXAMPLES))
      if (id !== "getPickupCode") expect(JSON.stringify(examples), id).not.toContain('"000000"');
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
        "StorefrontPhoto.small_url",
        "StorefrontPhoto.width",
        "StorefrontPhoto.height",
        // What the shop says of itself (ADR-099): its words, and how long its voice lasts, never where it's kept.
        "PublicStorefront.presentation",
        "ShopDetails.id",
        "ShopDetails.note",
        "ShopDetails.voice",
        "ShopRecording.seconds",
        "PublicStorefront.category_ids",
        "PublicStorefront.categories",
        "CategoryRef.id",
        "CategoryRef.name",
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

  it("shows the catalog to everyone and to shops only through its own fields, at every depth (cat §13.1; T9, T64, T71)", () => {
    // Every field under each answer, its nested schemas included, so that nothing added to a shared
    // schema (an alias, a draft, an operator, a rights record, a registration) reaches guests or
    // shops unseen. Whoever adds a field here adds it to its audience's whitelist on purpose.
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const values = ["ChoiceValue", "NumberValue", "BooleanValue"].flatMap((schema) =>
      of(schema, ["type", "key", "label", "display", "on_card", "value"]),
    );
    const image = [
      ...of("CatalogImage", ["id", "kind", "alt_text", "width", "height", "sizes"]),
      ...of("CatalogImageSize", ["width", "url"]),
    ];
    const pack = [...of("Pack", ["count", "container", "size"]), ...of("PackSize", ["value", "unit"])];
    const card = ["id", "title", "attributes", "image"];
    const variantCard = [...card, "brand", "model", "grade", "generic", "pack"];
    const entry = ["status", "version", "category_id", "schema_version"];
    const summary = of("CatalogVariantSummary", variantCard);
    const catalogEntry = [
      ...of("CatalogFamilyEntry", ["kind", ...card, "images", ...entry, "required_attribute_keys", "variants"]),
      ...of("CatalogVariantEntry", ["kind", ...variantCard, "images", ...entry, "family", "conditions", "merged_into"]),
      ...of("CatalogFamilyRef", ["id", "title"]),
      ...of("CatalogVariantRef", ["id", "title"]),
      ...summary,
      ...values,
      ...image,
      ...pack,
    ];
    const pinned: Record<string, string[]> = {
      CatalogEntry: catalogEntry,
      CatalogEntryPage: [...of("CatalogEntryPage", ["items", "next_cursor", "total"]), ...catalogEntry],
      CatalogBrandPage: [
        ...of("CatalogBrandPage", ["items", "next_cursor"]),
        ...of("CatalogBrand", ["name", "entries"]),
      ],
      CategorySchema: [
        ...of("CategorySchema", ["category_id", "version", "attributes"]),
        ...of("ChoiceAttribute", ["type", "key", "label", "required", "on_card", "comparison", "choices"]),
        ...of("AttributeChoice", ["value", "label"]),
        ...of("NumberAttribute", ["type", "key", "label", "required", "on_card", "comparison", "unit"]),
        ...of("BooleanAttribute", ["type", "key", "label", "required", "on_card", "comparison"]),
      ],
      ShopTypeList: [...of("ShopTypeList", ["items"]), ...of("ShopType", ["id", "name", "category_ids", "family_ids"])],
    };
    const branchProduct = [
      ...of("BranchProduct", [
        "id",
        "branch",
        "variant",
        "variant_status",
        "condition",
        "state",
        "availability",
        "confirmed_at",
        "version",
        "registered_at",
        "updated_at",
      ]),
      ...of("BranchRef", ["id", "merchant_id", "name", "zone"]),
      ...of("ZoneRef", ["id", "name"]),
      ...summary,
      ...values,
      ...image,
      ...pack,
    ];
    pinned.BranchProductBatch = [
      ...of("BranchProductBatch", ["id", "branch", "results", "server_time"]),
      ...of("BranchProductRegistered", ["outcome", "variant_id", "condition", "registration"]),
      ...of("BranchProductChanged", ["outcome", "registration_id", "registration"]),
      ...of("BranchProductUnchanged", ["outcome", "variant_id", "condition", "registration_id", "registration"]),
      ...of("BranchProductRejected", ["outcome", "variant_id", "condition", "registration_id", "reason"]),
      ...branchProduct,
    ];
    pinned.BranchProductPage = [...of("BranchProductPage", ["items", "next_cursor"]), ...branchProduct];
    // Mes produits with prices and counts (ADR-090): the same registration, and the shop's own price and count.
    const priceAndStock = [
      ...of("BranchProductPrice", [
        "version",
        "availability",
        "amount_xof",
        "confirmed_at",
        "expires_at",
        "current",
        "not_current_reason",
        "withdrawal",
      ]),
      ...of("PriceWithdrawal", ["reason", "withdrawn_at"]),
      ...of("BranchProductStock", ["counts", "version"]),
      ...of("StockCounts", ["on_hand", "free", "reserved", "pooled", "uncovered"]),
    ];
    const listedProduct = [
      ...branchProduct.map((field) => field.replace(/^BranchProduct\./u, "BranchListedProduct.")),
      ...of("BranchListedProduct", ["price", "stock"]),
      ...priceAndStock,
    ];
    pinned.BranchListedProductPage = [
      ...of("BranchListedProductPage", ["items", "prices_hidden_reason", "next_cursor", "server_time"]),
      ...listedProduct,
    ];
    // The shop's own words on it (ADR-092), for its staff: never who wrote or recorded them.
    const ownDetails = [
      ...of("BranchProductDetails", ["id", "note", "voice", "saved_at", "taken_off_at", "photos"]),
      ...of("BranchProductRecording", ["recording_id", "seconds"]),
      // Its own photos (ADR-104), signed for its staff, with the id its page sends back.
      ...of("BranchProductPhoto", ["upload_id", "url", "small_url", "url_expires_at", "width", "height"]),
    ];
    pinned.BranchProductSaved = [
      ...of("BranchProductSaved", ["product", "details", "prices_hidden_reason", "server_time"]),
      ...listedProduct,
      ...ownDetails,
    ];
    pinned.BranchProductSheet = [
      ...of("BranchProductSheet", ["branch", "variant", "lines", "prices_hidden_reason", "server_time"]),
      ...of("BranchProductLine", ["condition", "registration", "price", "stock", "no_price_reason", "details"]),
      ...ownDetails,
      ...of("BranchProductStanding", ["id", "version", "state", "availability"]),
      ...of("BranchRef", ["id", "merchant_id", "name", "zone"]),
      ...of("ZoneRef", ["id", "name"]),
      ...priceAndStock,
      ...of("CatalogVariantEntry", ["kind", ...variantCard, "images", ...entry, "family", "conditions", "merged_into"]),
      ...of("CatalogFamilyRef", ["id", "title"]),
      ...of("CatalogVariantRef", ["id", "title"]),
      ...values,
      ...image,
      ...pack,
    ];
    for (const [schema, fields] of Object.entries(pinned)) {
      expect(properties({ $ref: `#/components/schemas/${schema}` }).sort(), schema).toEqual(
        [...new Set(fields)].sort(),
      );
    }
    // Every public catalog read, and Mes produits' answers, answer one of the pinned schemas.
    const answers: Record<string, string> = {
      listShopTypes: "ShopTypeList",
      searchCatalog: "CatalogEntryPage",
      listCatalogBrands: "CatalogBrandPage",
      getCatalogEntry: "CatalogEntry",
      getCategorySchema: "CategorySchema",
      listBranchProducts: "BranchListedProductPage",
      getBranchProduct: "BranchProductSheet",
      saveBranchProduct: "BranchProductSaved",
      registerBranchProducts: "BranchProductBatch",
      updateBranchProducts: "BranchProductBatch",
    };
    for (const [id, schema] of Object.entries(answers)) {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      if (!op) throw new Error(`${id} isn't declared`);
      const responses = operationOf(op.path, op.method).responses as Record<string, JsonObject>;
      const content = (responses[String(op.ok.status)]?.content as JsonObject)["application/json"] as JsonObject;
      expect(refName(content.schema), id).toBe(schema);
    }
    expect(
      OPERATIONS.filter(
        (op) => op.public && /^\/v1\/(?:catalog\/(?:entries|brands)|shop-types|categories\/)/u.test(op.path),
      )
        .map((op) => op.id)
        .sort(),
    ).toEqual(["getCatalogEntry", "getCategorySchema", "listCatalogBrands", "listShopTypes", "searchCatalog"]);
    const status = (schemas.CatalogEntryStatus as JsonObject).enum;
    expect(status).toEqual(["published", "archived"]);
    const kind = ((schemas.CatalogImage as JsonObject).properties as JsonObject).kind as JsonObject;
    expect(kind.enum).toEqual(["exact", "representative"]);
  });

  it("shows a price to buyers and guests, the shop's list to its staff and the packs followed to Studio, only through their own fields, at every depth (spec §6; cat §9; T2, T9, T11, T66)", () => {
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const card = properties({ $ref: "#/components/schemas/CatalogVariantSummary" });
    const zone = of("ZoneRef", ["id", "name"]);
    // A public price: the shop by its page's id, its name and its zone, never the branch's or the
    // merchant's own id, a unit count, a registration, or who confirmed it.
    const price = [
      ...of("DailyPrice", ["id", "version", "shop", "amount_xof", "confirmed_at", "expires_at", "reservable"]),
      ...of("DailyPriceShop", ["public_id", "name", "zone"]),
      ...zone,
    ];
    const line = [
      ...of("BranchPrice", [
        "variant",
        "version",
        "availability",
        "amount_xof",
        "confirmed_at",
        "expires_at",
        "current",
        "not_current_reason",
        "withdrawal",
      ]),
      ...of("PriceWithdrawal", ["reason", "withdrawn_at"]),
      ...card,
    ];
    const branch = [...of("BranchRef", ["id", "merchant_id", "name", "zone"]), ...zone];
    const entry = properties({ $ref: "#/components/schemas/StudioCatalogEntryRef" });
    const use = of("DailyPackUse", ["registrations", "prices", "price_inquiries", "price_alerts"]);
    const published = ["status", "version", "category_id", "schema_version"];
    const entryCard = ["id", "title", "attributes", "image", "images", ...published];
    // A photo of the shop's own by its public copies alone, never the id of its file (ADR-104; T9, T14).
    const besideItsPrice = [
      ...of("ShopProductDetails", ["id", "note", "voice", "photos"]),
      "ShopRecording.seconds",
      ...of("StorefrontPhoto", ["url", "small_url", "width", "height"]),
    ];
    const pinned: Record<string, string[]> = {
      DailyProductPage: [
        ...of("DailyProductPage", ["items", "next_cursor", "words_served", "voice_served", "server_time"]),
        ...of("DailyProduct", ["variant", "shops", "lowest", "counted_until"]),
        ...card,
        ...price,
      ],
      DailyPriceComparison: [
        ...of("DailyPriceComparison", [
          "variant",
          "images",
          "variant_version",
          "followed",
          "merged_into",
          "shops",
          "range",
          "prices",
          "counted_until",
          "server_time",
        ]),
        ...of("DailyPriceRange", ["lowest_xof", "highest_xof"]),
        ...of("CatalogVariantRef", ["id", "title"]),
        ...card,
        ...price.map((field) => field.replace(/^DailyPrice\./u, "ComparedPrice.")),
        // Beside the price here alone, what its shop says and shows of the product (ADR-092, ADR-104): never who did.
        "ComparedPrice.details",
        ...besideItsPrice,
      ],
      // What Trouve-moi ça lists first (ADR-094): the comparison's own prices. Of those above the buyer's price, a count
      // and an amount, never which; and never what the buyer would pay (T8).
      ListedProducts: [
        ...of("ListedProducts", ["items", "count", "above", "in_catalog", "matches", "counted_until", "server_time"]),
        // With none at the buyer's price, the catalog's own cards of what the words name, as its search gives them.
        ...of("CatalogFamilyEntry", ["kind", ...entryCard, "required_attribute_keys", "variants"]),
        ...of("CatalogVariantEntry", [
          "kind",
          ...entryCard,
          "brand",
          "model",
          "grade",
          "generic",
          "pack",
          "family",
          "conditions",
          "merged_into",
        ]),
        ...of("CatalogFamilyRef", ["id", "title"]),
        ...of("CatalogVariantRef", ["id", "title"]),
        ...of("ListedProduct", ["variant", "price", "total_xof"]),
        ...of("ListedAbove", ["count", "lowest_total_xof"]),
        ...card,
        ...price.map((field) => field.replace(/^DailyPrice\./u, "ComparedPrice.")),
        "ComparedPrice.details",
        ...besideItsPrice,
      ],
      BranchPriceList: [
        ...of("BranchPriceList", ["branch", "hidden_reason", "items", "next_cursor", "server_time"]),
        ...branch,
        ...line,
      ],
      BranchPriceResults: [
        ...of("BranchPriceResults", ["branch", "results", "server_time"]),
        ...of("BranchPriceConfirmed", ["outcome", "variant_id", "price"]),
        ...of("BranchPriceRefused", ["outcome", "variant_id", "reason", "price"]),
        ...branch,
        ...line,
      ],
      DailyPackStopPreview: [
        ...of("DailyPackStopPreview", ["preview_id", "entry", "affected", "expires_at", "server_time"]),
        ...entry,
        ...use,
      ],
      StudioDailyPack: [
        ...of("StudioDailyPack", ["followed", "followed_since", "followed_by", "stopped_at", "gaps"]),
        ...of("DailyPackGap", ["kind", "attribute_key"]),
      ],
      DailyPackChange: [
        ...of("DailyPackChange", ["id", "entry", "followed", "reason", "by", "changed_at"]),
        ...entry,
        ...properties({ $ref: "#/components/schemas/Operator" }),
      ],
    };
    for (const [schema, fields] of Object.entries(pinned))
      expect(properties({ $ref: `#/components/schemas/${schema}` }).sort(), schema).toEqual(
        [...new Set(fields)].sort(),
      );
    // Studio's entry says it, and the previews of a stop, an archive and a merge carry the same
    // counts and nothing else (T8).
    const field = (schema: string, name: string) =>
      ((schemas[schema] as JsonObject).properties as JsonObject)[name] as JsonObject;
    expect(refName(field("StudioCatalogEntry", "daily_pack"))).toBe("StudioDailyPack");
    expect(refName(field("DailyPackStopPreview", "affected"))).toBe("DailyPackUse");
    for (const schema of ["CatalogArchivePreview", "VariantMergePreview"])
      expect(refName((field(schema, "affected").properties as JsonObject).daily_pack), schema).toBe("DailyPackUse");
    // Every operation of Le Prix du Jour's paths answers one of them, and only its two reads are a
    // guest's (T19).
    const answers: Record<string, string> = {
      listDailyProducts: "DailyProductPage",
      compareDailyPrices: "DailyPriceComparison",
      listBranchPrices: "BranchPriceList",
      confirmBranchPrices: "BranchPriceResults",
      followDailyPack: "DailyPackChange",
      previewDailyPackStop: "DailyPackStopPreview",
      stopDailyPack: "DailyPackChange",
    };
    const daily = OPERATIONS.filter((op) =>
      /^\/v1\/(?:daily-prices|branches\/\{branch_id\}\/prices|studio\/(?:daily-pack|catalog-entries\/\{entry_id\}\/daily))/u.test(
        op.path,
      ),
    );
    expect(Object.fromEntries(daily.map((op) => [op.id, "json" in op.ok ? metaOf(op.ok.json)?.id : ""]))).toEqual(
      answers,
    );
    expect(daily.filter((op) => op.public).map((op) => op.id)).toEqual(["listDailyProducts", "compareDailyPrices"]);
    // Trouve-moi ça's own read of them is a guest's too, sent as a POST so the buyer's price is in no address (T8).
    const listed = OPERATIONS.find((op) => op.id === "searchListedProducts");
    expect([listed?.method, listed?.public, listed?.query]).toEqual(["post", true, undefined]);
    for (const op of daily.filter((candidate) => candidate.path.startsWith("/v1/studio/")))
      expect(op.studioRoles, op.id).toEqual(["admin"]);
  });

  it("give prices whose range and count are their rows', in spec §6's order, none past its 24 hours (T1, T2; A06)", () => {
    type Price = { id: string; amount_xof: number; confirmed_at: string; expires_at: string };
    type ShopPrice = Price & { shop: { public_id: string } };
    const counts = (price: Omit<Price, "id">, now: string) =>
      Date.parse(price.expires_at) - Date.parse(price.confirmed_at) === 24 * 3_600_000 &&
      Date.parse(price.confirmed_at) <= Date.parse(now) &&
      Date.parse(now) < Date.parse(price.expires_at);
    const comparisons = Object.values(SUCCESS_EXAMPLES["compareDailyPrices"] ?? {}).map(
      (example) =>
        example.value as {
          variant: { id: string };
          shops: number;
          followed: boolean;
          range?: { lowest_xof: number; highest_xof: number };
          prices: ShopPrice[];
          counted_until?: string;
          server_time: string;
        },
    );
    /** The soonest end of `prices`, none past a hundred here: until when their count is known (T2). */
    const firstEnd = (prices: readonly { expires_at: string }[]) => prices.map((price) => price.expires_at).sort()[0];
    expect(comparisons.some((c) => c.prices.length === 3)).toBe(true);
    for (const comparison of comparisons) {
      const { prices } = comparison;
      expect(comparison.shops).toBe(prices.length);
      expect(comparison.counted_until).toBe(firstEnd(prices));
      if (!comparison.followed) expect(prices).toEqual([]);
      expect(prices.every((price) => counts(price, comparison.server_time))).toBe(true);
      const amounts = prices.map((price) => price.amount_xof);
      expect(comparison.range).toEqual(
        prices.length === 0 ? undefined : { lowest_xof: Math.min(...amounts), highest_xof: Math.max(...amounts) },
      );
      expect(prices).toEqual(
        [...prices].sort(
          (a, b) =>
            a.amount_xof - b.amount_xof ||
            Date.parse(b.confirmed_at) - Date.parse(a.confirmed_at) ||
            (a.id < b.id ? -1 : 1),
        ),
      );
    }
    // B10's list: a lowest price exactly when a shop has one, each counting now, the packs with a
    // price first, then by title.
    type Product = {
      variant: { id: string; title: string };
      shops: number;
      lowest?: ShopPrice;
      counted_until?: string;
    };
    const products = Object.values(SUCCESS_EXAMPLES["listDailyProducts"] ?? {}).map(
      (example) => example.value as { items: Product[]; server_time: string },
    );
    expect(products.some((list) => list.items.some((product) => product.shops > 1))).toBe(true);
    // The first price to end isn't always the lowest: one example shows it.
    expect(
      products.some(({ items }) => items.some((item) => (item.counted_until ?? "~") < (item.lowest?.expires_at ?? ""))),
    ).toBe(true);
    let matched = 0;
    for (const { items, server_time } of products) {
      for (const { variant, shops, lowest, counted_until } of items) {
        expect(lowest === undefined).toBe(shops === 0);
        if (lowest) expect(counts(lowest, server_time)).toBe(true);
        // The count is known until the first of its prices ends (T2): ahead, never after the lowest's own
        // end, and the soonest end of the same prices in the comparison.
        expect(counted_until === undefined).toBe(shops === 0);
        if (shops > 0) expect(Date.parse(counted_until ?? "")).toBeGreaterThan(Date.parse(server_time));
        if (lowest) expect(Date.parse(counted_until ?? "")).toBeLessThanOrEqual(Date.parse(lowest.expires_at));
        const compared = comparisons.find((one) => one.variant.id === variant.id && one.prices.length === shops);
        if (shops > 0 && compared) {
          matched += 1;
          expect(counted_until).toBe(firstEnd(compared.prices));
        }
      }
      expect(items).toEqual(
        [...items].sort(
          (a, b) =>
            Number(a.shops === 0) - Number(b.shops === 0) || a.variant.title.localeCompare(b.variant.title, "fr"),
        ),
      );
    }
    expect(matched).toBeGreaterThan(0);
    // What Trouve-moi ça lists (ADR-094): prices that count now, cheapest first, none dearer than one it leaves out.
    type Listed = {
      items: { price: ShopPrice; total_xof: number }[];
      count: number;
      above?: { count: number; lowest_total_xof: number };
      in_catalog: boolean;
      matches: unknown[];
      counted_until?: string;
      server_time: string;
    };
    for (const { value } of Object.values(SUCCESS_EXAMPLES["searchListedProducts"] ?? {})) {
      const { items, count, above, in_catalog, matches, counted_until, server_time } = value as Listed;
      expect(items).toHaveLength(count);
      expect(items.every(({ price }) => counts(price, server_time))).toBe(true);
      const totals = items.map(({ total_xof }) => total_xof);
      expect(totals).toEqual([...totals].sort((a, b) => a - b));
      if (above) expect(above.lowest_total_xof).toBeGreaterThan(totals.at(-1) ?? 0);
      expect(counted_until === undefined).toBe(count === 0 && above === undefined);
      if (count > 0) expect(in_catalog).toBe(true);
      expect(matches.length > 0).toBe(count === 0 && in_catalog);
    }
    // A shop's page: its own prices, all counting now, the latest confirmed first, then by title.
    type Page = {
      storefront: { public_id: string };
      prices: (Price & { variant: { title: string } })[];
      price_count: number;
      counted_until?: string;
      server_time: string;
    };
    const pages = Object.values(SUCCESS_EXAMPLES["getPublicStorefront"] ?? {}).map((example) => example.value as Page);
    expect(pages.some((page) => page.prices.length > 0)).toBe(true);
    for (const { prices, price_count, counted_until, server_time } of pages) {
      expect(price_count).toBe(prices.length);
      expect(counted_until).toBe(firstEnd(prices));
      expect(prices.every((price) => counts(price, server_time))).toBe(true);
      expect(prices).toEqual(
        [...prices].sort(
          (a, b) =>
            Date.parse(b.confirmed_at) - Date.parse(a.confirmed_at) ||
            a.variant.title.localeCompare(b.variant.title, "fr"),
        ),
      );
    }
    // A price's id is one shop's: no two shops share one (FQ51).
    const shopOf = new Map<string, string>();
    const shown = [
      ...comparisons.flatMap((comparison) => comparison.prices),
      ...products.flatMap((list) => list.items.flatMap((product) => product.lowest ?? [])),
    ];
    for (const price of shown) {
      expect(shopOf.get(price.id) ?? price.shop.public_id, price.id).toBe(price.shop.public_id);
      shopOf.set(price.id, price.shop.public_id);
    }
    // On its shop's page, a price is the one the comparison shows: same id, amount and time.
    const both = pages.flatMap(({ prices = [], storefront }) =>
      prices.flatMap((own) => shown.filter(({ id }) => id === own.id).map((price) => ({ own, price, storefront }))),
    );
    expect(both.length).toBeGreaterThan(0);
    for (const { own, price, storefront } of both) {
      const { id, amount_xof, confirmed_at, expires_at, shop } = price;
      expect(own).toMatchObject({ id, amount_xof, confirmed_at, expires_at });
      expect(shop.public_id).toBe(storefront.public_id);
    }
    // The shop's list says "current" exactly when the price counts, and why when it doesn't.
    type Line = Partial<Price> & {
      version: number;
      availability?: string;
      current: boolean;
      not_current_reason?: string;
      withdrawal?: object;
    };
    const lists = Object.values(SUCCESS_EXAMPLES["listBranchPrices"] ?? {}).map(
      (example) => example.value as { items: Line[]; server_time: string },
    );
    const lines = lists.flatMap((list) => list.items.map((item) => ({ item, now: list.server_time })));
    expect(lines.length).toBeGreaterThan(0);
    for (const { item, now } of lines) {
      const { amount_xof, confirmed_at, expires_at } = item;
      const priced = amount_xof !== undefined && confirmed_at !== undefined && expires_at !== undefined;
      expect(item.version === 0, item.not_current_reason).toBe(!priced);
      expect(item.not_current_reason === undefined).toBe(item.current);
      if (item.not_current_reason === "never_priced") expect(priced).toBe(false);
      if (item.current || item.not_current_reason === "no_free_unit")
        expect(priced && counts({ amount_xof, confirmed_at, expires_at }, now)).toBe(true);
      if (item.not_current_reason === "expired")
        expect(priced && counts({ amount_xof, confirmed_at, expires_at }, now)).toBe(false);
      expect(item.availability === undefined).toBe(!priced);
      if (item.current || item.not_current_reason === "withdrawn") expect(item.availability).toBe("in_stock");
      if (item.not_current_reason === "unavailable") expect(item.availability).toBe("unavailable");
      // Why Mon Bro withdrew it stays on the line past its 24 hours, until the shop's next word.
      if (item.not_current_reason === "withdrawn") expect(item.withdrawal).toBeDefined();
      if (item.current) expect(item.withdrawal).toBeUndefined();
    }
  });

  it("shows a private answer to its buyer and its shop, an alert, a favourite and a saving to their buyer, and a check to Studio, only through their own fields, at every depth (spec §6, §20, §35; T8, T9, T10, T11; FQ48)", () => {
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const at = (schema: string) => properties({ $ref: `#/components/schemas/${schema}` });
    const card = at("CatalogVariantSummary");
    const zone = of("ZoneRef", ["id", "name"]);
    const price = at("DailyPrice");
    const shop = [...of("DailyPriceShop", ["public_id", "name", "zone"]), ...zone];
    const branch = [...of("BranchRef", ["id", "merchant_id", "name", "zone"]), ...zone];
    const inquiry = ["id", "variant", "state", "asked_at", "expires_at", "answered", "zones", "shops", "counted_until"];
    const answer = of("BranchPriceAnswer", ["id", "version", "state", "amount_xof", "answered_at", "expires_at"]);
    const drawn = ["id", "variant", "shop", "amount_xof", "confirmed_at", "expires_at"];
    const pinned: Record<string, string[]> = {
      PriceInquiryCount: of("PriceInquiryCount", ["shops", "server_time"]),
      PriceInquiry: [
        ...of("PriceInquiry", [...inquiry, "answers", "lowest", "server_time"]),
        ...of("PriceAnswer", ["id", "version", "shop", "amount_xof", "answered_at", "expires_at", "reservable"]),
        ...of("PriceAnswerShop", ["name", "zone", "public_id"]),
        ...card,
        ...shop,
        ...price,
      ],
      PriceInquiryPage: [
        ...of("PriceInquiryPage", ["items", "answers", "answers_until", "next_cursor", "server_time"]),
        ...of("PriceInquirySummary", [...inquiry, "answers", "answers_until"]),
        ...zone,
        ...card,
      ],
      // The shop reads when each buyer asked: no name, phone, zone, or other shop.
      BranchPriceInquiryPage: [
        ...of("BranchPriceInquiryPage", ["branch", "items", "next_cursor", "server_time"]),
        ...of("BranchPriceInquiry", ["variant", "waiting", "askers", "asker_count", "price"]),
        ...of("BranchPriceAsker", ["inquiry_id", "asked_at", "expires_at", "answer"]),
        ...answer,
        ...at("BranchPrice"),
        ...branch,
        ...card,
      ],
      PriceAnswerResult: [...of("PriceAnswerResult", ["answer", "server_time"]), ...answer],
      PriceAlertList: [
        ...of("PriceAlertList", ["items", "limit", "server_time"]),
        ...of("PriceAlert", ["id", "version", "variant", "target_xof", "zones", "state", "expires_at", "reached"]),
        ...card,
        ...price,
      ],
      FavouritePage: [
        ...of("FavouritePage", ["items", "next_cursor", "server_time"]),
        ...of("FavouritePack", ["type", "id", "saved_at", "variant", "followed", "shops", "lowest", "counted_until"]),
        // A shop followed (ADR-099), as its public page has it.
        ...of("FavouriteShop", ["type", "id", "saved_at", "shop", "standing", "categories", "photo"]),
        ...at("CategoryRef"),
        ...at("StorefrontPhoto"),
        ...card,
        ...price,
      ],
      Savings: [
        ...of("Savings", ["total_xof", "items", "next_cursor", "server_time"]),
        ...of("Saving", [
          "purchase_id",
          "product",
          "quantity",
          "branch",
          "paid_xof",
          "collected_at",
          "reference",
          "saved_xof",
          "simulated",
          "refunded_xof",
          "corrected_at",
        ]),
        ...of("SavingReference", ["shop", "amount_xof", "total_xof", "confirmed_at"]),
        ...at("OfferProduct"),
        ...branch,
        ...shop,
      ],
      StudioPriceCheckPage: [
        ...of("StudioPriceCheckPage", [
          "items",
          "honoured",
          "different_amount",
          "unavailable",
          "next_cursor",
          "server_time",
        ]),
        ...of("StudioPriceCheckSummary", [...drawn, "outcome", "recorded_at"]),
        ...of("StudioCheckedShop", ["branch_id", "name", "zone"]),
        ...zone,
        ...card,
      ],
      StudioPriceCheck: [
        ...of("StudioPriceCheck", [...drawn, "place", "current", "result", "server_time"]),
        ...of("StudioPriceCheckResult", ["outcome", "note", "price_withdrawn", "by", "recorded_at"]),
        ...of("StudioCheckedShop", ["branch_id", "name", "zone"]),
        ...at("PickupPlace"),
        ...at("Operator"),
        ...zone,
        ...card,
      ],
    };
    for (const [schema, fields] of Object.entries(pinned))
      expect(at(schema).sort(), schema).toEqual([...new Set(fields)].sort());
    // Each operation of the stage's second part answers one of them; a guest reads none (T19), and
    // support reads a check that only an administrator records (FQ121).
    const answers: Record<string, string> = {
      countPriceInquiryShops: "PriceInquiryCount",
      createPriceInquiry: "PriceInquiry",
      listMyPriceInquiries: "PriceInquiryPage",
      getPriceInquiry: "PriceInquiry",
      listBranchPriceInquiries: "BranchPriceInquiryPage",
      answerPriceInquiry: "PriceAnswerResult",
      withdrawPriceAnswer: "PriceAnswerResult",
      listMyPriceAlerts: "PriceAlertList",
      createPriceAlert: "PriceAlertResult",
      updatePriceAlert: "PriceAlertResult",
      deletePriceAlert: "",
      listMyFavourites: "FavouritePage",
      saveFavourite: "FavouriteResult",
      removeFavourite: "",
      getMySavings: "Savings",
      listStudioPriceChecks: "StudioPriceCheckPage",
      getStudioPriceCheck: "StudioPriceCheck",
      recordStudioPriceCheck: "StudioPriceCheck",
    };
    const second = OPERATIONS.filter((op) =>
      /^\/v1\/(?:price-inquir|me\/(?:price-|favourites|savings)|branches\/\{branch_id\}\/price-|studio\/price-checks)/u.test(
        op.path,
      ),
    );
    expect(Object.fromEntries(second.map((op) => [op.id, "json" in op.ok ? metaOf(op.ok.json)?.id : ""]))).toEqual(
      answers,
    );
    expect(second.filter((op) => op.public)).toEqual([]);
    expect(Object.fromEntries(second.flatMap((op) => (op.studioRoles ? [[op.id, op.studioRoles]] : [])))).toEqual({
      listStudioPriceChecks: ["admin", "support"],
      getStudioPriceCheck: ["admin", "support"],
      recordStudioPriceCheck: ["admin"],
    });
    // A private answer is in its buyer's inquiry and nowhere else, its shop's own copy in its list
    // and commands, and an alert's target in its buyer's alerts alone (T8, T11; A07).
    const answering = (schema: string) =>
      OPERATIONS.filter((op) => {
        const name = "json" in op.ok ? metaOf(op.ok.json)?.id : undefined;
        return name !== undefined && at(name).some((field) => field.startsWith(`${schema}.`));
      })
        .map((op) => op.id)
        .sort();
    expect(answering("PriceAnswer")).toEqual(["createPriceInquiry", "getPriceInquiry"]);
    expect(answering("BranchPriceAnswer")).toEqual([
      "answerPriceInquiry",
      "listBranchPriceInquiries",
      "withdrawPriceAnswer",
    ]);
    expect(answering("PriceAlert")).toEqual(["createPriceAlert", "listMyPriceAlerts", "updatePriceAlert"]);
    expect(answering("Saving")).toEqual(["getMySavings"]);
  });

  it("give price requests, alerts, savings and checks that agree with themselves (T1, T2, T45; A07, A12, A13)", () => {
    const DAY = 24 * 3_600_000;
    const time = (at: string) => Date.parse(at);
    const values = <T>(op: string) => Object.values(SUCCESS_EXAMPLES[op] ?? {}).map((example) => example.value as T);
    type Held = { id: string; amount_xof: number; answered_at: string; expires_at: string; reservable?: boolean };
    type Current = { id: string; amount_xof: number; confirmed_at: string; expires_at: string };
    const publicIds = new Set(
      values<{ prices: Current[] }>("compareDailyPrices").flatMap(({ prices }) => prices.map(({ id }) => id)),
    );
    const holds = (from: string, until: string, now: string) =>
      time(until) - time(from) === DAY && time(from) <= time(now) && time(now) < time(until);
    const counts = (price: Current, now: string) => holds(price.confirmed_at, price.expires_at, now);
    type Inquiry = {
      id: string;
      state: string;
      asked_at: string;
      expires_at: string;
      answered: boolean;
      answers: Held[];
      shops: number;
      lowest?: Current;
      counted_until?: string;
      server_time: string;
    };
    // A count of shops says until when it holds (T2): ahead, and never after the lowest price's own end.
    const countHolds = (of: { shops: number; lowest?: Current; counted_until?: string }, now: string) => {
      expect(of.counted_until === undefined).toBe(of.shops === 0);
      if (of.shops > 0) expect(time(of.counted_until ?? "")).toBeGreaterThan(time(now));
      if (of.lowest) expect(time(of.counted_until ?? "")).toBeLessThanOrEqual(time(of.lowest.expires_at));
    };
    const inquiries = [...values<Inquiry>("getPriceInquiry"), ...values<Inquiry>("createPriceInquiry")];
    expect(inquiries.some(({ answers }) => answers.length > 1)).toBe(true);
    for (const inquiry of inquiries) {
      const { state, asked_at, expires_at, answered, answers, shops, lowest, server_time } = inquiry;
      countHolds(inquiry, server_time);
      expect(time(expires_at) - time(asked_at)).toBe(DAY);
      if (state === "open") expect(holds(asked_at, expires_at, server_time)).toBe(true);
      if (state === "expired") expect(time(server_time)).toBeGreaterThanOrEqual(time(expires_at));
      // Each answer holds now, the cheapest first, and is never the public price beside it (T11).
      expect(answers.every((one) => holds(one.answered_at, one.expires_at, server_time))).toBe(true);
      expect(answers.map(({ amount_xof }) => amount_xof)).toEqual(
        answers.map(({ amount_xof }) => amount_xof).sort((a, b) => a - b),
      );
      if (answers.length > 0) expect(answered).toBe(true);
      expect(lowest === undefined).toBe(shops === 0);
      if (lowest) expect(counts(lowest, server_time)).toBe(true);
      for (const { id } of answers) expect(publicIds.has(id), id).toBe(false);
      if (state === "not_followed") expect(answers.every((one) => !one.reservable)).toBe(true);
    }
    type Listed = {
      items: (Omit<Inquiry, "answers"> & { answers: number; answers_until?: string; variant: { id: string } })[];
      answers: number;
      answers_until?: string;
      next_cursor?: string;
      server_time: string;
    };
    let matched = 0;
    const lists = values<Listed>("listMyPriceInquiries");
    expect(lists.some(({ next_cursor }) => next_cursor !== undefined)).toBe(true);
    for (const { items, answers, answers_until, next_cursor, server_time } of lists) {
      // A count of answers is known until the first of them ends (T2): that end is ahead, and the soonest of
      // the same answers in the inquiry.
      for (const one of items) {
        countHolds(one, server_time);
        expect(one.answers_until === undefined).toBe(one.answers === 0);
        if (one.answers === 0) continue;
        expect(time(one.answers_until ?? "")).toBeGreaterThan(time(server_time));
        const read = inquiries.find(({ id, answers: held }) => id === one.id && held.length === one.answers);
        if (read === undefined) continue;
        matched += 1;
        expect(one.answers_until).toBe(read.answers.map((held) => held.expires_at).sort()[0]);
      }
      // The list's own count is every page's: this page's alone when there's no other.
      const here = items.reduce((sum, one) => sum + one.answers, 0);
      const soonest = items.flatMap((one) => one.answers_until ?? []).sort()[0];
      if (next_cursor === undefined) expect([answers, answers_until]).toEqual([here, soonest]);
      else {
        expect(answers).toBeGreaterThan(here);
        expect(time(answers_until ?? "")).toBeGreaterThan(time(server_time));
        expect(time(answers_until ?? "")).toBeLessThan(time(soonest ?? ""));
      }
      expect(new Set(items.map(({ variant }) => variant.id)).size).toBe(items.length);
      for (const one of items) if (one.answers > 0) expect(one.answered).toBe(true);
    }
    expect(matched).toBeGreaterThan(0);
    // One row per pack, however many ask, the first to ask first (A07).
    type Asker = { asked_at: string; expires_at: string; answer?: Held & { state: string } };
    type Row = { waiting: number; askers: Asker[]; asker_count: number; variant: object; price: { variant: object } };
    for (const { items, server_time } of values<{ items: Row[]; server_time: string }>("listBranchPriceInquiries"))
      for (const { waiting, askers, asker_count, variant, price } of items) {
        // Waiting: who may still be answered and holds no answer, one taken back included.
        const held = ({ answer }: Asker) => answer?.state === "held";
        const [first, then] = [askers.filter((one) => !held(one)), askers.filter(held)];
        expect(waiting).toBe(first.filter((one) => time(server_time) < time(one.expires_at)).length);
        expect(asker_count).toBe(askers.length);
        expect(askers).toEqual([...first, ...then]);
        for (const group of [first, then])
          expect(group.map((one) => one.asked_at)).toEqual(group.map((one) => one.asked_at).sort());
        expect(price.variant).toEqual(variant);
        for (const { answer } of askers)
          if (answer?.state === "held") expect(holds(answer.answered_at, answer.expires_at, server_time)).toBe(true);
      }
    // An alert is reached by a price that counts, at or under its target, while it watches (A12).
    type Alert = { state: string; target_xof: number; expires_at: string; reached?: Current };
    const alerts = values<{ items: Alert[]; server_time: string }>("listMyPriceAlerts");
    expect(alerts.some(({ items }) => items.some((one) => one.reached))).toBe(true);
    for (const { items, server_time } of alerts)
      for (const { state, target_xof, expires_at, reached } of items) {
        if (state === "active") expect(time(server_time)).toBeLessThan(time(expires_at));
        if (state === "expired") expect(time(server_time)).toBeGreaterThanOrEqual(time(expires_at));
        if (!reached) continue;
        expect(state).toBe("active");
        expect(reached.amount_xof).toBeLessThanOrEqual(target_xof);
        expect(counts(reached, server_time)).toBe(true);
      }
    type Kept = { type: string; followed?: boolean; shops?: number; lowest?: Current; counted_until?: string };
    for (const { items, server_time } of values<{ items: Kept[]; server_time: string }>("listMyFavourites"))
      for (const one of items) {
        const { type, followed, shops, lowest } = one;
        if (type !== "pack") continue;
        countHolds({ ...one, shops: shops ?? 0 }, server_time);
        expect(lowest === undefined).toBe(shops === 0);
        if (!followed) expect(shops).toBe(0);
        if (lowest) expect(counts(lowest, server_time)).toBe(true);
      }
    // Spec §20: the reference for the quantity, less what was paid; nothing negative, and no total
    // from a purchase without one (T45; A13).
    type Bought = {
      quantity: number;
      paid_xof: number;
      reference?: { amount_xof: number; total_xof: number };
      simulated?: boolean;
      saved_xof?: number;
      refunded_xof?: number;
      corrected_at?: string;
    };
    for (const { total_xof, items } of values<{ total_xof: number; items: Bought[] }>("getMySavings")) {
      for (const { quantity, paid_xof, reference, saved_xof, refunded_xof, corrected_at } of items) {
        expect(saved_xof === undefined).toBe(reference === undefined);
        expect(corrected_at === undefined).toBe(refunded_xof === undefined);
        expect(refunded_xof ?? 0).toBeLessThanOrEqual(paid_xof);
        if (!reference) continue;
        expect(reference.total_xof).toBe(reference.amount_xof * quantity);
        // Given back, a part or the whole, its product was returned or never received: it saved nothing (A13).
        const kept = refunded_xof === undefined ? 1 : 0;
        expect(saved_xof).toBe(kept * Math.max(0, reference.total_xof - paid_xof));
      }
      // Made-up money saves nobody anything real (T44).
      const real = items.filter((one) => one.simulated !== true);
      expect(total_xof).toBe(real.reduce((sum, one) => sum + (one.saved_xof ?? 0), 0));
    }
    // A price honoured is never taken down, and one taken down is no longer the shop's current one.
    type Check = { current: boolean; result?: { outcome: string; price_withdrawn: boolean } };
    for (const { current, result } of values<Check>("recordStudioPriceCheck")) {
      if (result?.outcome === "honoured") expect(result.price_withdrawn).toBe(false);
      if (result?.price_withdrawn) expect(current).toBe(false);
      expect(result).toBeDefined();
    }
    for (const { items } of values<{ items: { outcome?: string; recorded_at?: string }[] }>("listStudioPriceChecks"))
      for (const { outcome, recorded_at } of items) expect(outcome === undefined).toBe(recorded_at === undefined);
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

  it("shows a request to a branch's staff, and their own offer back, only through their own fields, at every depth (spec §5; ai §7.2; T8, T9, T10; FQ48)", () => {
    // No budget, buyer's name or phone, other zones, other shops' offers or whether the buyer sees
    // the offer. Whoever adds a field here adds it to the shop's whitelist on purpose.
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const branch = [...of("BranchRef", ["id", "merchant_id", "name", "zone"]), ...of("ZoneRef", ["id", "name"])];
    const image = [
      ...of("CatalogImage", ["id", "kind", "alt_text", "width", "height", "sizes"]),
      ...of("CatalogImageSize", ["width", "url"]),
    ];
    const pack = [...of("Pack", ["count", "container", "size"]), ...of("PackSize", ["value", "unit"])];
    const summary = [
      ...of("CatalogVariantSummary", [
        "id",
        "title",
        "attributes",
        "image",
        "brand",
        "model",
        "grade",
        "generic",
        "pack",
      ]),
      ...["ChoiceValue", "NumberValue", "BooleanValue"].flatMap((schema) =>
        of(schema, ["type", "key", "label", "display", "on_card", "value"]),
      ),
      ...image,
      ...pack,
    ];
    const photo = of("PrivatePhoto", ["id", "url", "small_url", "url_expires_at"]);
    const requirement = ["type", "key", "label", "display", "importance", "source", "value"];
    const requirements = [
      ...of("ChoiceRequirement", requirement),
      ...of("NumberRequirement", [...requirement, "comparison"]),
      ...of("BooleanRequirement", requirement),
    ];
    const match = of("LeadMatch", ["registration_id", "variant", "condition", "alternative"]);
    const offerProduct = of("OfferProduct", ["variant", "catalog_version", "condition", "alternative"]);
    // `wants_cheaper` is a yes or a no, never the amount it was read from (T8; ADR-094).
    const lead = [
      "id",
      "reference",
      "branch",
      "state",
      "quantity",
      "condition",
      "zone",
      "category",
      "wants_cheaper",
      "expires_at",
      "received_at",
    ];
    const category = of("IntentCategory", ["id", "name"]);
    const thread = of("Thread", ["id", "intent_id", "branch", "state", "last_message_at", "created_at"]);
    const pinned: Record<string, string[]> = {
      LeadPage: [
        ...of("LeadPage", ["items", "next_cursor", "server_time"]),
        ...of("LeadSummary", [...lead, "title", "image", "requirements", "matches", "offer_state"]),
        ...category,
        ...requirements,
        ...match,
        ...branch,
        ...summary,
      ],
      Lead: [
        ...of("Lead", [
          ...lead,
          "revision",
          "product",
          "requirements",
          "description",
          "accepts_alternatives",
          "warranty",
          "photos",
          "matches",
          "offers",
          "thread_id",
          "server_time",
        ]),
        ...of("IntentProduct", [
          "kind",
          "entry_id",
          "version",
          "title",
          "brand",
          "model",
          "grade",
          "pack",
          "image",
          "archived",
        ]),
        ...category,
        ...requirements,
        ...match,
        ...of("LeadOfferSummary", ["id", "version", "state"]),
        ...branch,
        ...photo,
        ...summary,
      ],
      BranchOffer: [
        ...of("BranchOffer", [
          "id",
          "version",
          "intent_id",
          "intent_revision",
          "branch",
          "product",
          "quantity",
          "unit_price_xof",
          "fees",
          "total_xof",
          "valid_until",
          "warranty_months",
          "note",
          "details",
          "thread_id",
          "server_time",
          "photo_ids",
          "state",
          "sent_at",
          "accepted_at",
          "previous",
        ]),
        ...of("ShopDetails", ["id", "note", "voice"]),
        "ShopRecording.seconds",
        // Its own earlier terms: never the reservation, the buyer or the budget (T8, T20).
        ...of("OfferVersion", [
          "version",
          "product",
          "quantity",
          "unit_price_xof",
          "fees",
          "total_xof",
          "valid_until",
          "warranty_months",
          "note",
        ]),
        ...offerProduct,
        ...of("OfferFee", ["label", "amount_xof"]),
        ...branch,
        ...summary,
      ],
      // The branch's own offers carry its photos by id alone: the actual item's photos are read by
      // the buyer and Studio (T71), so no URL at any depth.
      BranchOfferPage: [
        ...of("BranchOfferPage", ["items", "next_cursor", "server_time"]),
        ...of("BranchOfferSummary", [
          "id",
          "version",
          "intent_id",
          "intent_revision",
          "branch",
          "product",
          "quantity",
          "total_xof",
          "valid_until",
          "state",
          "sent_at",
        ]),
        ...offerProduct,
        ...branch,
        ...summary,
      ],
      // A thread is read by its buyer and its branch alike: the author is a side, never a name.
      Thread: [...thread, ...branch],
      ThreadMessagePage: [
        ...of("ThreadMessagePage", ["thread", "items", "next_cursor", "server_time"]),
        ...of("ThreadMessage", ["id", "author", "body", "hidden", "sent_at"]),
        ...thread,
        ...branch,
      ],
    };
    for (const [schema, fields] of Object.entries(pinned)) {
      expect(properties({ $ref: `#/components/schemas/${schema}` }).sort(), schema).toEqual(
        [...new Set(fields)].sort(),
      );
    }
    // Every operation a branch's staff call on demand answers one of the pinned schemas, or a receipt.
    const answers: Record<string, string> = {
      listLeads: "LeadPage",
      getLead: "Lead",
      reportIntent: "ReportReceipt",
      createOffer: "BranchOffer",
      reviseOffer: "BranchOffer",
      withdrawOffer: "BranchOffer",
      getBranchOffer: "BranchOffer",
      listBranchOffers: "BranchOfferPage",
      openLeadThread: "Thread",
      listThreadMessages: "ThreadMessagePage",
      sendThreadMessage: "ThreadMessage",
      reportThreadMessage: "ReportReceipt",
    };
    for (const [id, schema] of Object.entries(answers)) {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      if (!op) throw new Error(`${id} isn't declared`);
      const responses = operationOf(op.path, op.method).responses as Record<string, JsonObject>;
      const content = (responses[String(op.ok.status)]?.content as JsonObject)["application/json"] as JsonObject;
      expect(refName(content.schema), id).toBe(schema);
    }
    expect(properties({ $ref: "#/components/schemas/ReportReceipt" }).sort()).toEqual(
      ["ReportReceipt.id", "ReportReceipt.received_at"].sort(),
    );
    expect(((schemas.ThreadMessage as JsonObject).properties as JsonObject).author).toEqual(
      expect.objectContaining({ enum: ["buyer", "branch"] }),
    );
  });

  it("shows the counter to a branch's staff, and a storefront and its reviews to guests, only through their own fields, at every depth (spec §14, §20; T8, T9, T13, T16; FQ44, FQ48)", () => {
    // A shop reads a reservation and a purchase by reference, never a buyer's name, phone, budget or
    // pickup code; a guest reads a review without its author, purchase or price. Whoever adds a field
    // here adds it to its audience's whitelist on purpose.
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const branch = [...of("BranchRef", ["id", "merchant_id", "name", "zone"]), ...of("ZoneRef", ["id", "name"])];
    const product = [
      ...of("OfferProduct", ["variant", "catalog_version", "condition", "alternative"]),
      ...of("CatalogVariantSummary", [
        "id",
        "title",
        "attributes",
        "image",
        "brand",
        "model",
        "grade",
        "generic",
        "pack",
      ]),
      ...["ChoiceValue", "NumberValue", "BooleanValue"].flatMap((schema) =>
        of(schema, ["type", "key", "label", "display", "on_card", "value"]),
      ),
      ...of("CatalogImage", ["id", "kind", "alt_text", "width", "height", "sizes"]),
      ...of("CatalogImageSize", ["width", "url"]),
      ...of("Pack", ["count", "container", "size"]),
      ...of("PackSize", ["value", "unit"]),
    ];
    // What a Plan d'offre adds to the purchase it made: its price and what was paid of it, never whose, nor the payment.
    const fromPlan = of("CampaignPurchase", [
      "campaign_id",
      "final_xof",
      "paid_online_xof",
      "simulated",
      "late",
      "ended_because",
    ]);
    const reservation = [
      // `source` says which of the shop's own prices it was made at, never the request, the offer or the answer.
      ...of("BranchReservation", [
        "source",
        "id",
        "reference",
        "state",
        "branch",
        "product",
        "quantity",
        "total_xof",
        "amount_due_xof",
        "deadline",
        "on_hold",
        "stock_exception",
        "campaign",
        "purchase_id",
        "created_at",
      ]),
      ...fromPlan,
      ...branch,
      ...product,
    ];
    // No time beyond the purchase's month: a shop can't match a review to a handover (FQ44).
    const review = [
      ...of("BranchReview", [
        "id",
        "price_compliance",
        "accuracy",
        "availability",
        "service",
        "collection",
        "text",
        "purchase_month",
        "response",
        "branch",
        "hidden",
        "reported",
      ]),
      ...of("ReviewResponse", ["text", "responded_at"]),
      ...branch,
    ];
    const pinned: Record<string, string[]> = {
      BranchReservation: reservation,
      BranchReservationPage: [...of("BranchReservationPage", ["items", "next_cursor", "server_time"]), ...reservation],
      BranchPurchasePage: [
        ...of("BranchPurchasePage", ["items", "next_cursor", "server_time"]),
        ...of("BranchPurchaseSummary", [
          "id",
          "reference",
          "state",
          "title",
          "product",
          "quantity",
          "amount_due_xof",
          "on_hold",
          "deadline",
          "campaign",
          "handed_over_at",
        ]),
        ...fromPlan,
        ...product,
      ],
      BranchPurchase: [
        ...of("BranchPurchase", [
          "id",
          "reference",
          "state",
          "branch",
          "product",
          "quantity",
          "amount_due_xof",
          "on_hold",
          "reservation_id",
          "deadline",
          "campaign",
          "receipt",
          "server_time",
          "handed_over_by",
        ]),
        ...fromPlan,
        ...of("Receipt", [
          "product",
          "quantity",
          "branch",
          "warranty_months",
          "fees",
          "total_xof",
          "paid_at_counter_xof",
          "paid_online_xof",
          "outstanding_xof",
          "counter_receipt_reference",
          "handed_over_at",
        ]),
        ...of("OfferFee", ["label", "amount_xof"]),
        ...branch,
        ...product,
      ],
      BranchDashboard: [
        ...of("BranchDashboard", [
          "branch",
          "pickups_due",
          "on_hold",
          "stock_exceptions",
          "unanswered_leads",
          "offers_to_reconfirm",
          "price_inquiries",
          "prices_to_confirm",
          "case_questions",
          "server_time",
        ]),
        ...branch,
      ],
      BranchReview: review,
      BranchReviewPage: [...of("BranchReviewPage", ["items", "next_cursor", "server_time"]), ...review],
      PublicStorefrontView: [
        ...of("PublicStorefrontView", [
          "storefront",
          "other_branches",
          "prices",
          "price_count",
          "counted_until",
          "products",
          "product_count",
          "campaigns",
          "server_time",
        ]),
        // What it has now, with a price while one counts (ADR-099): never how many, nor since when (T10).
        ...of("StorefrontProduct", ["variant", "price"]),
        ...of("ShopPrice", ["id", "amount_xof", "confirmed_at", "expires_at"]),
        // Stage 6: its Plans d'offre, as « Bons plans » lists them; campaigns.test.ts holds their fields.
        ...properties({ $ref: "#/components/schemas/CampaignSummary" }),
        // Stage 3: its own current prices, each its pack's public card (T9; spec §18).
        ...of("StorefrontPrice", ["id", "variant", "amount_xof", "confirmed_at", "expires_at"]),
        ...properties({ $ref: "#/components/schemas/CatalogVariantSummary" }),
        ...properties({ $ref: "#/components/schemas/PublicStorefront" }),
        ...of("StorefrontLink", ["public_id", "name", "zone", "standing"]),
      ],
      PublicReviewPage: [
        ...of("PublicReviewPage", ["summary", "items", "next_cursor"]),
        ...of("RatingSummary", ["reviews", "price_compliance", "accuracy", "availability", "service", "collection"]),
        ...of("PublicReview", [
          "id",
          "price_compliance",
          "accuracy",
          "availability",
          "service",
          "collection",
          "text",
          "purchase_month",
          "response",
        ]),
        ...of("ReviewResponse", ["text", "responded_at"]),
      ],
      // Mes boutiques (ADR-099): a shop by its public page, never how many follow it; a followed shop's news, never
      // another buyer; and its audience, four totals for the shop alone.
      StorefrontCardPage: [
        ...of("StorefrontCardPage", ["items", "next_cursor", "server_time"]),
        ...of("StorefrontCard", ["public_id", "name", "zone", "standing", "categories", "photo"]),
        ...of("ZoneRef", ["id", "name"]),
        ...of("CategoryRef", ["id", "name"]),
        ...of("StorefrontPhoto", ["url", "small_url", "width", "height"]),
      ],
      ShopNewsPage: [
        ...of("ShopNewsPage", ["items", "next_cursor", "counted_until", "server_time"]),
        ...of("PriceDropNews", ["type", "id", "shop", "at", "more", "variant", "before_xof", "price"]),
        ...of("NewProductNews", ["type", "id", "shop", "at", "more", "variant", "available", "price"]),
        ...of("BackInStockNews", ["type", "id", "shop", "at", "more", "variant", "available", "price"]),
        ...of("NewPlanNews", ["type", "id", "shop", "at", "more", "campaign"]),
        ...of("ShopPrice", ["id", "amount_xof", "confirmed_at", "expires_at"]),
        ...of("DailyPriceShop", ["public_id", "name", "zone"]),
        ...of("ZoneRef", ["id", "name"]),
        ...properties({ $ref: "#/components/schemas/CatalogVariantSummary" }),
        ...properties({ $ref: "#/components/schemas/CampaignSummary" }),
      ],
      ShopAudience: of("ShopAudience", [
        "followers",
        "new_followers",
        "visits",
        "product_views",
        "since",
        "server_time",
      ]),
    };
    for (const [schema, fields] of Object.entries(pinned)) {
      expect(properties({ $ref: `#/components/schemas/${schema}` }).sort(), schema).toEqual(
        [...new Set(fields)].sort(),
      );
    }
    // Every operation of a branch's counter and reviews, and every public storefront read, answers
    // one of the pinned schemas, or a receipt.
    const answers: Record<string, string> = {
      listBranchReservations: "BranchReservationPage",
      listBranchPurchases: "BranchPurchasePage",
      getBranchPurchase: "BranchPurchase",
      redeemPurchase: "BranchPurchase",
      reportPurchaseNotSupplied: "BranchPurchase",
      getBranchDashboard: "BranchDashboard",
      listBranchReviews: "BranchReviewPage",
      respondToReview: "BranchReview",
      reportReview: "ReportReceipt",
      getPublicStorefront: "PublicStorefrontView",
      listStorefrontReviews: "PublicReviewPage",
      listStorefronts: "StorefrontCardPage",
      recordStorefrontVisit: "",
      getShopAudience: "ShopAudience",
    };
    for (const [id, schema] of Object.entries(answers)) {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      if (!op) throw new Error(`${id} isn't declared`);
      if (!("json" in op.ok)) {
        expect(schema, id).toBe("");
        continue;
      }
      const responses = operationOf(op.path, op.method).responses as Record<string, JsonObject>;
      const content = (responses[String(op.ok.status)]?.content as JsonObject)["application/json"] as JsonObject;
      expect(refName(content.schema), id).toBe(schema);
    }
    // The map is every such operation, found from the paths, so a new one can't answer an unpinned
    // schema unseen: the public reads under /v1/storefronts/, and the branch's counter and reviews
    // under its id (T20), with the handover, which names its branch in the body.
    const counter =
      /^\/v1\/(?:storefronts(?:\/|$)|branches\/\{branch_id\}\/(?:reservations|purchases|dashboard|reviews|audience)|purchases\/\{purchase_id\}\/redeem$)/u;
    expect(
      OPERATIONS.filter((op) => counter.test(op.path))
        .map((op) => op.id)
        .sort(),
    ).toEqual(Object.keys(answers).sort());
    expect(
      OPERATIONS.filter((op) => op.public && op.path.startsWith("/v1/storefronts"))
        .map((op) => op.id)
        .sort(),
    ).toEqual(["getPublicStorefront", "listStorefrontReviews", "listStorefronts", "recordStorefrontVisit"]);
    // A visit from a dead session is told so, never taken for a guest's: it may be the shop's own staff.
    expect(OPERATIONS.find((op) => op.id === "recordStorefrontVisit")?.errors).toEqual(["UNAUTHENTICATED"]);
  });

  it("tell a buyer only what a followed shop did and what it is now, the latest first, and a shop only totals (ADR-099; T2, T9, T16, T46)", () => {
    const time = (instant: string) => Date.parse(instant);
    const values = <T>(id: string) => Object.values(SUCCESS_EXAMPLES[id] ?? {}).map((example) => example.value as T);
    interface News {
      type: string;
      shop: { public_id: string };
      at: string;
      more?: number;
      variant?: { id: string };
      before_xof?: number;
      available?: boolean;
      price?: { amount_xof: number; confirmed_at: string; expires_at: string };
      campaign?: { state: string; shop: object; confirmed: number };
    }
    const pages = values<{ items: News[]; counted_until?: string; server_time: string }>("listMyShopNews");
    const seen = new Set(pages.flatMap(({ items }) => items.map((one) => one.type)));
    expect([...seen].sort()).toEqual(["back_in_stock", "new_plan", "new_product", "price_drop"]);
    for (const { items, counted_until, server_time } of pages) {
      expect(items).toEqual([...items].sort((a, b) => time(b.at) - time(a.at)));
      const ends = items.flatMap(({ price }) => (price === undefined ? [] : [time(price.expires_at)]));
      expect(counted_until === undefined ? undefined : time(counted_until)).toBe(
        ends.length === 0 ? undefined : Math.min(...ends),
      );
      for (const { type, at, price, before_xof, available, more, shop, campaign } of items) {
        expect(time(at)).toBeLessThanOrEqual(time(server_time));
        expect(time(server_time) - time(at)).toBeLessThan(14 * 86_400_000);
        if (price !== undefined) {
          expect(time(price.confirmed_at) <= time(server_time) && time(server_time) < time(price.expires_at)).toBe(
            true,
          );
          expect(time(price.expires_at) - time(price.confirmed_at)).toBe(86_400_000);
        }
        // A price lowered is one that counts, under the one before; what is sold out has none.
        if (type === "price_drop") expect(price?.amount_xof ?? 0).toBeLessThan(before_xof ?? 0);
        if (available === false) expect(price).toBeUndefined();
        if (campaign !== undefined) expect(campaign.shop).toEqual(shop);
        // Three of a kind for a shop and a day, the last of which says how many others.
        const alike = items.filter(
          (one) =>
            one.type === type && one.shop.public_id === shop.public_id && one.at.slice(0, 10) === at.slice(0, 10),
        );
        expect(alike.length).toBeLessThanOrEqual(3);
        if (more !== undefined) expect([alike.length, alike.at(-1)?.at]).toEqual([3, at]);
      }
      // One line for a shop's product.
      const products = items.flatMap(({ shop, variant }) =>
        variant === undefined ? [] : [`${shop.public_id} ${variant.id}`],
      );
      expect(new Set(products).size).toBe(products.length);
    }
    for (const page of values<{ followers: number; new_followers: number; since: string }>("getShopAudience")) {
      expect(page.new_followers).toBeLessThanOrEqual(page.followers);
      expect(page.since.slice(8)).toBe("01T00:00:00Z");
    }
    // No answer a buyer, a guest or another shop reads says how many follow one.
    const counted = Object.entries(schemas).filter(([, schema]) =>
      Object.keys(((schema as JsonObject).properties ?? {}) as JsonObject).some((name) => /follower|visit/u.test(name)),
    );
    expect(counted.map(([name]) => name)).toEqual(["ShopAudience"]);
    // A shop's products: those with a price first, each price one of the page's, then by title.
    interface Shown {
      prices: { id: string }[];
      products?: { variant: { title: string }; price?: { id: string } }[];
      product_count?: number;
    }
    for (const { prices, products, product_count } of values<Shown>("getPublicStorefront")) {
      if (products === undefined) continue;
      expect(product_count).toBe(products.length);
      expect(products.flatMap(({ price }) => (price === undefined ? [] : [price.id])).sort()).toEqual(
        prices.map((price) => price.id).sort(),
      );
      expect(products).toEqual(
        [...products].sort(
          (a, b) =>
            Number(b.price !== undefined) - Number(a.price !== undefined) ||
            a.variant.title.localeCompare(b.variant.title, "fr"),
        ),
      );
    }
  });

  it("show Studio the prices cut by more than half, and let an administrator alone show one to followers (ADR-099, FQ163; T6, T9, T54)", () => {
    const ops = OPERATIONS.filter((op) => op.path.startsWith("/v1/studio/price-drops"));
    expect(Object.fromEntries(ops.map((op) => [op.id, op.studioRoles]))).toEqual({
      listStudioPriceDrops: ["admin", "support"],
      showStudioPriceDrop: ["admin"],
    });
    // Nothing is written in it: what's shown is the drop they read, by its version.
    const show = ops.find((op) => op.id === "showStudioPriceDrop");
    expect([show?.versioned, show?.idempotent, show?.body]).toEqual([true, true, undefined]);
    expect(Object.keys((schemas["StudioPriceDrop"] as JsonObject).properties as JsonObject).sort()).toEqual([
      "amount_xof",
      "before_xof",
      "expires_at",
      "id",
      "lowered_at",
      "shop",
      "variant",
      "version",
    ]);
    interface Drop {
      before_xof: number;
      amount_xof: number;
      lowered_at: string;
      expires_at: string;
    }
    const pages = Object.values(SUCCESS_EXAMPLES["listStudioPriceDrops"] ?? {}).map(
      ({ value }) => value as { items: Drop[]; server_time: string },
    );
    expect(pages.length).toBeGreaterThan(0);
    for (const { items, server_time } of pages) {
      expect(items).toEqual([...items].sort((a, b) => Date.parse(b.lowered_at) - Date.parse(a.lowered_at)));
      for (const { before_xof, amount_xof, expires_at } of items) {
        expect(amount_xof * 2).toBeLessThan(before_xof);
        expect(Date.parse(expires_at)).toBeGreaterThan(Date.parse(server_time));
      }
    }
  });

  it("shows a case to its buyer, and accounts, cases and reported content to Studio, only through their own fields, at every depth (spec §17, §19, §20, §32; T8, T9, T13, T14; FQ44)", () => {
    // A buyer reads their case without Studio's internal notes or who acted; Studio reads an account
    // masked to a reference and two digits, a request without its budget, a review without its
    // author, a message as its snapshot. Whoever adds a field here adds it to its audience's
    // whitelist on purpose.
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const branch = [...of("BranchRef", ["id", "merchant_id", "name", "zone"]), ...of("ZoneRef", ["id", "name"])];
    const photo = of("PrivatePhoto", ["id", "url", "small_url", "url_expires_at"]);
    const operator = of("Operator", ["user_id", "display_name"]);
    const money = of("SupportMoney", ["paid_online_xof", "paid_at_counter_xof", "refund_due_xof"]);
    const appeal = of("SupportAppeal", ["statement", "sent_at", "answer", "answered_at"]);
    const subject = [...of("SupportSubject", ["type", "id", "reference", "title", "branch"]), ...branch];
    // About a payment (Stage 4): our reference, the problem and what was decided, never its amounts
    // held for the shop, nor what the shop answered (T9, T42).
    const casePayment = of("SupportCasePayment", [
      "payment_id",
      "reference",
      "problem",
      "product_title",
      "branch",
      "simulated",
      "decision",
      "awaiting_recovery",
    ]);
    const buyerCase = [
      ...casePayment,
      ...of("SupportCase", [
        "id",
        "reference",
        "kind",
        "state",
        "subject",
        "payment",
        "statement",
        "evidence",
        "on_hold",
        "next_news_at",
        "history",
        "resolution",
        "appeal",
        "opened_at",
        "updated_at",
        "server_time",
      ]),
      ...subject,
      ...photo,
      ...of("SupportEvent", ["kind", "at", "text", "photos"]),
      ...of("SupportResolution", ["outcome", "message", "decided_at", "new_deadline", "money"]),
      ...money,
      ...appeal,
    ];
    const caseRef = of("StudioCaseRef", ["id", "reference", "kind", "state"]);
    const caseAccount = of("StudioCaseAccount", ["account_id", "reference", "phone_suffix"]);
    const studioCase = [
      ...of("StudioSupportCase", [
        "id",
        "reference",
        "kind",
        "state",
        "opened_by",
        "account",
        "subject",
        "money",
        "shop",
        "not_supplied",
        "statement",
        "evidence",
        "proofs",
        "next_news_at",
        "can_ask_shop",
        "can_decide",
        "on_hold",
        "assignee",
        "history",
        "resolution",
        "appeal",
        "your_part",
        "version",
        "opened_at",
        "updated_at",
        "server_time",
      ]),
      ...caseAccount,
      ...of("StudioSupportSubject", [
        "type",
        "id",
        "reference",
        "title",
        "quantity",
        "branch",
        "reservation_state",
        "purchase_state",
        "total_xof",
        "amount_due_xof",
        "deadline",
      ]),
      ...branch,
      ...photo,
      ...operator,
      ...of("StudioSupportEvent", ["kind", "at", "text", "photos", "proofs", "next_news_at", "by"]),
      ...of("StudioSupportResolution", [
        "outcome",
        "decision",
        "rest_lost",
        "message",
        "shop_message",
        "product",
        "reason",
        "by",
        "decided_at",
        "new_deadline",
        "money",
      ]),
      ...money,
      ...appeal,
      // About a payment (Stage 4, S07): its money by our references alone, never the partner's (T13);
      // the shop's side apart from the buyer's; and what operators attached.
      ...of("StudioCaseMoney", [
        "payment_id",
        "payment_reference",
        "payment_state",
        "simulated",
        "problem",
        "received_xof",
        "taken_back_xof",
        "confirmed_back_xof",
        "refund_owed_xof",
        "refunds",
        "at_counter_xof",
        "order",
        "holds_share",
        "decision",
        "decision_waiting",
        "debt",
        "reference",
        "owed_xof",
        "returned_at",
        "left_xof",
        "case_id",
        "correction_options",
        "options_wait_for",
        "corrections",
      ]),
      ...of("CorrectionWait", ["kind", "id", "reference"]),
      ...of("CorrectionOrder", ["id", "reference"]),
      // Who bears a payment the partner took back (FQ127): what each choice would move, and who chose.
      ...of("CorrectionOption", ["kind", "effect", "needs_proof"]),
      ...of("CorrectionEffect", [
        "amount_xof",
        "refund_xof",
        "shop_loses_xof",
        "shop_owes_xof",
        "lost_xof",
        "left_xof",
        "order",
        "confirms_xof",
        "frees",
        "sale_id",
        "reference",
        "branch",
        "share_xof",
        "still_held_by",
      ]),
      ...of("StudioCorrection", [
        "id",
        "reference",
        "simulated",
        "difference_id",
        "case_id",
        "kind",
        "effect",
        "state",
        "reason",
        "shop_message",
        "by",
        "proposed_at",
        "decided_by",
        "decided_at",
        "decision_note",
        "can_approve",
        "version",
      ]),
      ...of("StudioPaidOrder", [
        "id",
        "reference",
        "state",
        "for",
        "campaign_id",
        "maximum_price_xof",
        "final_price_xof",
        "collected_at",
        "share",
      ]),
      ...of("PaymentProduct", ["catalog_version", "variant", "condition", "quantity", "branch"]),
      ...properties({ $ref: "#/components/schemas/CatalogVariantSummary" }),
      ...of("ShopShare", ["amount_xof", "state", "reasons", "payable_from"]),
      // Each refund as its buyer reads it, by our reference: no word of the partner's, nor its reference.
      ...of("Refund", [
        "id",
        "reference",
        "amount_xof",
        "reason",
        "state",
        "late",
        "awaiting_recovery",
        "owed_since",
        "sent_at",
        "confirmed_at",
      ]),
      ...of("StudioCaseShop", ["branch", "simulated", "reference", "sale", "payout", "question", "evidence", "appeal"]),
      // What a shop said of a piece it couldn't supply: Studio's alone (FQ140).
      ...of("StudioNotSupplied", ["reason", "said_by", "said_at"]),
      ...of("BranchCaseSale", [
        "sale_id",
        "reference",
        "product_title",
        "condition",
        "quantity",
        "final_price_xof",
        "share_xof",
        "at_counter_xof",
        "collected_at",
      ]),
      ...of("BranchCasePayout", ["payout_id", "reference", "state", "amount_xof"]),
      ...of("BranchCaseQuestion", ["text", "asked_at", "answer_by", "waits", "late", "answered_at"]),
      ...of("BranchCaseAppealView", ["statement", "sent_at", "answer", "answered_at"]),
      ...of("StudioProof", ["id", "content_type", "url", "url_expires_at", "added_at", "by"]),
    ];
    const accountAction = [
      ...of("StudioAccountAction", [
        "id",
        "kind",
        "case",
        "reason",
        "by",
        "at",
        "sessions_ended",
        "state_before",
        "state_after",
        "active_sessions_after",
        "server_time",
      ]),
      ...caseRef,
      ...operator,
    ];
    const offer = [...of("StudioIntentOffer", ["id", "branch", "state", "total_xof"]), ...branch];
    const effect = of("StudioIntentEffect", ["offers_suspended", "threads_read_only", "reservations_kept"]);
    const decision = [
      ...of("StudioIntentDecision", [
        "id",
        "intent_id",
        "outcome",
        "reason",
        "by",
        "decided_at",
        "reports_decided",
        "applied",
        "suspended_offers",
      ]),
      ...operator,
      ...effect,
      ...offer,
    ];
    const reportDecision = [...of("StudioReportDecision", ["outcome", "reason", "by", "decided_at"]), ...operator];
    const reviewReport = [
      ...of("StudioReviewReport", [
        "id",
        "state",
        "review_id",
        "branch",
        "price_compliance",
        "accuracy",
        "availability",
        "service",
        "collection",
        "text",
        "purchase_month",
        "response",
        "hidden",
        "reason",
        "note",
        "received_at",
        "decision",
      ]),
      ...branch,
      ...reportDecision,
    ];
    // What a shop says of a product, reported (ADR-092): never who reported it, nor who wrote or recorded it.
    const detailsReport = [
      ...of("StudioDetailsReport", [
        "id",
        "state",
        "details_id",
        "branch",
        "variant",
        "shop_note",
        "voice",
        "photos",
        "saved_at",
        "shown",
        "hidden",
        "reason",
        "note",
        "received_at",
        "decision",
      ]),
      "ShopRecording.seconds",
      ...of("CatalogVariantRef", ["id", "title"]),
      // Its own photos of it (ADR-104), signed for the operator.
      ...of("PrivatePhoto", ["id", "url", "small_url", "url_expires_at"]),
      ...branch,
      ...reportDecision,
    ];
    const messageReport = [
      ...of("StudioMessageReport", [
        "id",
        "state",
        "message_id",
        "thread_id",
        "branch",
        "author",
        "body",
        "sent_at",
        "reported_by",
        "reason",
        "note",
        "received_at",
        "decision",
      ]),
      ...branch,
      ...reportDecision,
    ];
    const pinned: Record<string, string[]> = {
      SupportCase: buyerCase,
      SupportCasePage: [
        ...of("SupportCasePage", ["items", "next_cursor", "server_time"]),
        ...of("SupportCaseSummary", [
          "id",
          "reference",
          "kind",
          "state",
          "subject",
          "payment",
          "on_hold",
          "opened_at",
          "updated_at",
        ]),
        ...casePayment,
        ...subject,
      ],
      StudioAccountSearchResult: [
        ...of("StudioAccountSearchResult", ["items", "more", "server_time"]),
        ...of("StudioAccountMatch", ["account_id", "reference", "phone_suffix", "cases"]),
        ...caseRef,
      ],
      StudioAccountView: [
        ...of("StudioAccountView", ["access", "account", "allowed_actions", "server_time"]),
        ...of("StudioAccountAccess", ["id", "case", "reason", "opened_by", "opened_at", "expires_at"]),
        ...caseRef,
        ...operator,
        ...of("StudioAccount", [
          "id",
          "reference",
          "phone_suffix",
          "state",
          "zones",
          "active_sessions",
          "created_at",
          "cases",
        ]),
        ...of("ZoneRef", ["id", "name"]),
      ],
      StudioAccountAction: accountAction,
      StudioSupportCase: studioCase,
      StudioSupportCasePage: [
        ...of("StudioSupportCasePage", ["items", "next_cursor", "server_time"]),
        ...of("StudioSupportCaseSummary", [
          "id",
          "reference",
          "kind",
          "problem",
          "state",
          "opened_by",
          "account",
          "branch",
          "subject_title",
          "simulated",
          "waits_for_shop",
          "correction_waits",
          "next_news_at",
          "on_hold",
          "assignee",
          "opened_at",
          "updated_at",
        ]),
        ...caseAccount,
        ...branch,
        ...operator,
      ],
      StudioIntentReportPage: [
        ...of("StudioIntentReportPage", ["items", "next_cursor", "server_time"]),
        ...of("StudioIntentReportSummary", [
          "intent_id",
          "title",
          "condition",
          "quantity",
          "buyer",
          "reasons",
          "reports",
          "state",
          "outcome",
          "first_reported_at",
        ]),
      ],
      StudioIntent: [
        ...of("StudioIntent", [
          "id",
          "state",
          "buyer",
          "product",
          "requirements",
          "condition",
          "quantity",
          "zones",
          "description",
          "accepts_alternatives",
          "warranty",
          "photos",
          "reports",
          "offers",
          "threads",
          "reservations",
          "decisions",
          "expires_at",
          "created_at",
          "server_time",
        ]),
        ...of("IntentProduct", [
          "kind",
          "entry_id",
          "version",
          "title",
          "brand",
          "model",
          "grade",
          "pack",
          "image",
          "archived",
        ]),
        ...of("Pack", ["count", "container", "size"]),
        ...of("PackSize", ["value", "unit"]),
        ...of("CatalogImage", ["id", "kind", "alt_text", "width", "height", "sizes"]),
        ...of("CatalogImageSize", ["width", "url"]),
        ...of("ChoiceRequirement", ["type", "key", "label", "display", "importance", "source", "value"]),
        ...of("NumberRequirement", ["type", "key", "label", "display", "importance", "source", "value", "comparison"]),
        ...of("BooleanRequirement", ["type", "key", "label", "display", "importance", "source", "value"]),
        ...photo,
        ...of("StudioIntentReport", ["id", "state", "branch", "reason", "note", "received_at"]),
        ...offer,
        ...decision,
      ],
      StudioIntentRemovalPreview: [
        ...of("StudioIntentRemovalPreview", [
          "preview_id",
          "intent_id",
          "buyer",
          "offers",
          "effect",
          "expires_at",
          "server_time",
        ]),
        ...offer,
        ...effect,
      ],
      StudioIntentDecision: decision,
      ShopRecordingLink: of("ShopRecordingLink", ["url", "url_expires_at", "seconds", "server_time"]),
      StudioDetailsReport: detailsReport,
      StudioDetailsReportPage: [
        ...of("StudioDetailsReportPage", ["items", "next_cursor", "server_time"]),
        ...detailsReport,
      ],
      StudioReviewReport: reviewReport,
      StudioReviewReportPage: [
        ...of("StudioReviewReportPage", ["items", "next_cursor", "server_time"]),
        ...reviewReport,
      ],
      StudioMessageReport: messageReport,
      StudioMessageReportPage: [
        ...of("StudioMessageReportPage", ["items", "next_cursor", "server_time"]),
        ...messageReport,
      ],
      StudioCaseDecisionPreview: [
        ...of("StudioCaseDecisionPreview", [
          "preview_id",
          "case_id",
          "simulated",
          "ends",
          "given_back_waits_for",
          "expires_at",
          "server_time",
        ]),
        ...of("StudioCaseEnd", [
          "decision",
          "refund_xof",
          "shop_loses_xof",
          "shop_owes_xof",
          "waits_for_payout",
          "still_held_by",
        ]),
      ],
      UploadTicket: of("UploadTicket", [
        "upload_id",
        "upload_url",
        "headers",
        "name",
        "value",
        "expires_at",
        "server_time",
      ]),
      StudioProofUpload: of("StudioProofUpload", [
        "id",
        "content_type",
        "status",
        "rejection",
        "created_at",
        "ready_at",
      ]),
    };
    for (const [schema, fields] of Object.entries(pinned)) {
      expect(properties({ $ref: `#/components/schemas/${schema}` }).sort(), schema).toEqual(
        [...new Set(fields)].sort(),
      );
    }
    const answers: Record<string, string> = {
      createSupportCase: "SupportCase",
      listMySupportCases: "SupportCasePage",
      getSupportCase: "SupportCase",
      addSupportCaseMessage: "SupportCase",
      appealSupportCase: "SupportCase",
      searchStudioAccounts: "StudioAccountSearchResult",
      createStudioSupportCase: "StudioSupportCase",
      openStudioAccount: "StudioAccountView",
      getStudioAccount: "StudioAccountView",
      revokeStudioAccountSessions: "StudioAccountAction",
      recordStudioAccountRequest: "StudioAccountAction",
      listStudioSupportCases: "StudioSupportCasePage",
      getStudioSupportCase: "StudioSupportCase",
      updateStudioSupportCase: "StudioSupportCase",
      resolveStudioSupportCase: "StudioSupportCase",
      writeToStudioCaseShop: "StudioSupportCase",
      promiseStudioCaseNews: "StudioSupportCase",
      addStudioCaseProofs: "StudioSupportCase",
      previewStudioCaseDecision: "StudioCaseDecisionPreview",
      decideStudioCase: "StudioSupportCase",
      answerStudioShopAppeal: "StudioSupportCase",
      proposeStudioCaseCorrection: "StudioSupportCase",
      createStudioProofUpload: "UploadTicket",
      getStudioProofUpload: "StudioProofUpload",
      listStudioIntentReports: "StudioIntentReportPage",
      getStudioIntent: "StudioIntent",
      previewStudioIntentRemoval: "StudioIntentRemovalPreview",
      dismissStudioIntentReports: "StudioIntentDecision",
      removeStudioIntent: "StudioIntentDecision",
      listStudioReviewReports: "StudioReviewReportPage",
      getStudioReviewReport: "StudioReviewReport",
      decideStudioReviewReport: "StudioReviewReport",
      listStudioMessageReports: "StudioMessageReportPage",
      getStudioMessageReport: "StudioMessageReport",
      decideStudioMessageReport: "StudioMessageReport",
      listStudioDetailsReports: "StudioDetailsReportPage",
      getStudioDetailsReport: "StudioDetailsReport",
      decideStudioDetailsReport: "StudioDetailsReport",
      getStudioDetailsRecording: "ShopRecordingLink",
    };
    for (const [id, schema] of Object.entries(answers)) {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      if (!op) throw new Error(`${id} isn't declared`);
      const responses = operationOf(op.path, op.method).responses as Record<string, JsonObject>;
      const content = (responses[String(op.ok.status)]?.content as JsonObject)["application/json"] as JsonObject;
      expect(refName(content.schema), id).toBe(schema);
    }
    // The map is every such operation, found from the paths, so a new one can't answer an unpinned
    // schema unseen.
    const support = /^\/v1\/(?:(?:me\/)?support|studio\/(?:account|support|intent|review|message|details|proof))/u;
    expect(
      OPERATIONS.filter((op) => support.test(op.path))
        .map((op) => op.id)
        .sort(),
    ).toEqual(Object.keys(answers).sort());
  });

  it("let Studio find an account only by a body it never logs, open it only through a case and a reason, and decide what was reported only as admin (spec §19, §32; T13)", () => {
    const op = (id: string) => {
      const found = OPERATIONS.find((candidate) => candidate.id === id);
      if (!found) throw new Error(`${id} isn't declared`);
      return found;
    };
    // The digits go in a POST's body: never in a path or a query string, which logs and caches keep.
    const search = op("searchStudioAccounts");
    expect(search.method).toBe("post");
    expect(search.query).toBeUndefined();
    expect(pathParameters(search.path)).toEqual([]);
    for (const candidate of OPERATIONS) {
      const names = Object.keys(candidate.query?.properties ?? {});
      expect(
        names.filter((name) => /digit|phone|reference/iu.test(name)),
        candidate.id,
      ).toEqual(candidate.id === "listBranchPurchases" ? ["reference"] : []);
    }
    // Opening an account names its case and a reason.
    const access = Schema.Compile(StudioAccountAccessCreate);
    expect(access.Check({ account_id: "acc_ben", case_id: "cas_ben", reason: "Examiner la déclaration." })).toBe(true);
    expect(access.Check({ account_id: "acc_ben", reason: "Examiner la déclaration." })).toBe(false);
    expect(access.Check({ account_id: "acc_ben", case_id: "cas_ben" })).toBe(false);
    const find = Schema.Compile(StudioAccountSearch);
    expect(find.Check({ by: "phone_digits", digits: "0001" })).toBe(true);
    expect(find.Check({ by: "phone_digits", digits: "22600000001" })).toBe(false);
    expect(find.Check({ by: "phone_digits", digits: "001" })).toBe(false);
    expect(find.Check({ by: "reference", reference: "B3KD-5RWU" })).toBe(true);
    expect(find.Check({ by: "reference", reference: "b3kd-5rwu" })).toBe(false);
    expect(find.Check({ by: "name", name: "Ben" })).toBe(false);
    // Support finds, opens and works cases; finance works on the cases about money alone, with the shop, the date
    // promised and the proofs, and has nothing else here; only admin decides a case and what's
    // reported (spec §32: least privilege; FQ71).
    const studio = SUPPORT_OPERATIONS.filter((o) => o.path.startsWith("/v1/studio/"));
    expect(
      studio
        .filter((o) => o.studioRoles?.includes("finance"))
        .map((o) => o.id)
        .sort(),
    ).toEqual([
      "addStudioCaseProofs",
      "createStudioProofUpload",
      "getStudioProofUpload",
      "getStudioSupportCase",
      "listStudioSupportCases",
      "promiseStudioCaseNews",
      "updateStudioSupportCase",
      "writeToStudioCaseShop",
    ]);
    const deciders = SUPPORT_OPERATIONS.filter((o) => o.studioRoles && !o.studioRoles.includes("support")).map(
      (o) => o.id,
    );
    expect(deciders.sort()).toEqual(
      [
        "answerStudioShopAppeal",
        "decideStudioCase",
        "decideStudioMessageReport",
        "decideStudioDetailsReport",
        "decideStudioReviewReport",
        "dismissStudioIntentReports",
        "previewStudioCaseDecision",
        "removeStudioIntent",
        "resolveStudioSupportCase",
      ].sort(),
    );
    for (const id of deciders) expect(op(id).studioRoles, id).toEqual(["admin"]);
  });

  it("gives a shop's recording an address only when it's sent or pressed, and never says who recorded or reported it (ADR-092; T9, T14, T15)", () => {
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    const pinned: Record<string, string[]> = {
      ShopRecordingTicket: [
        ...of("ShopRecordingTicket", ["recording_id", "upload_url", "headers", "expires_at", "server_time"]),
        ...of("ShopRecordingTicket", ["name", "value"]),
      ],
      ShopRecordingUpload: of("ShopRecordingUpload", [
        "id",
        "status",
        "rejection",
        "seconds",
        "created_at",
        "ready_at",
        "server_time",
      ]),
      ShopRecordingLink: of("ShopRecordingLink", ["url", "url_expires_at", "seconds", "server_time"]),
      ReportReceipt: of("ReportReceipt", ["id", "received_at"]),
    };
    for (const [schema, fields] of Object.entries(pinned))
      expect(properties({ $ref: `#/components/schemas/${schema}` }).sort(), schema).toEqual([...fields].sort());
    expect(
      Object.fromEntries(
        SHOP_DETAILS_OPERATIONS.map((op) => [op.id, "json" in op.ok ? metaOf(op.ok.json)?.id : undefined]),
      ),
    ).toEqual({
      createShopRecording: "ShopRecordingTicket",
      getShopRecordingUpload: "ShopRecordingUpload",
      getShopRecording: "ShopRecordingLink",
      reportShopDetails: "ReportReceipt",
    });
    // Only hearing one is open to guests, beside a price of the day; a dead session is told so, never taken for a guest.
    expect(SHOP_DETAILS_OPERATIONS.filter((op) => op.public).map((op) => [op.id, op.errors])).toEqual([
      ["getShopRecording", ["UNAUTHENTICATED"]],
    ]);
    // What buyers read of a recording is how long it lasts: no address, no id of a file. On an offer and on a shop's
    // page, no photo of a product's: an offer has its own (ADR-104).
    expect(properties({ $ref: "#/components/schemas/ShopDetails" }).sort()).toEqual([
      "ShopDetails.id",
      "ShopDetails.note",
      "ShopDetails.voice",
      "ShopRecording.seconds",
    ]);
    expect(properties({ $ref: "#/components/schemas/BranchPresentation" }).sort()).toEqual([
      "BranchPresentation.id",
      "BranchPresentation.note",
      "BranchPresentation.saved_at",
      "BranchPresentation.taken_off_at",
      "BranchPresentation.voice",
      "BranchProductRecording.recording_id",
      "BranchProductRecording.seconds",
    ]);
    const save = Schema.Compile(BranchProductDetailsSave);
    expect(save.Check({})).toBe(true);
    expect(save.Check({ note: "Livré avec sa télécommande.", recording_id: "upl_1" })).toBe(true);
    expect(save.Check({ note: "a".repeat(301) })).toBe(false);
    expect(save.Check({ note: "  " })).toBe(false);
    // Three photos at most, each once, alone or with the rest; a presentation takes none.
    expect(save.Check({ photo_upload_ids: [] })).toBe(true);
    expect(save.Check({ photo_upload_ids: ["upl_1", "upl_2", "upl_3"] })).toBe(true);
    expect(save.Check({ photo_upload_ids: ["upl_1", "upl_2", "upl_3", "upl_4"] })).toBe(false);
    expect(save.Check({ photo_upload_ids: ["upl_1", "upl_1"] })).toBe(false);
    const presentation = Schema.Compile(BranchPresentationSave);
    expect(presentation.Check({ note: "Du neuf, essayé devant vous." })).toBe(true);
    expect(presentation.Check({ photo_upload_ids: ["upl_1"] })).toBe(false);
    const recording = Schema.Compile(ShopRecordingCreate);
    expect(recording.Check({ content_type: "audio/mp4", byte_size: 1_000_000 })).toBe(true);
    expect(recording.Check({ content_type: "audio/mp4", byte_size: 1_000_001 })).toBe(false);
    expect(recording.Check({ content_type: "audio/webm", byte_size: 1000 })).toBe(false);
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

  it("register products only explicitly, one to 100 rows, a variant in a condition, its availability optional (cat §5.1, §5.2, §12.1)", () => {
    const register = Schema.Compile(BranchProductRegistration);
    const row = { variant_id: "var_ecranor_43ex1", condition: "new" };
    expect(register.Check({ selections: [row], confirmed: true })).toBe(true);
    expect(register.Check({ selections: [row], confirmed: false })).toBe(false);
    expect(register.Check({ selections: [row] })).toBe(false);
    expect(register.Check({ selections: [], confirmed: true })).toBe(false);
    expect(register.Check({ selections: Array.from({ length: 101 }, () => row), confirmed: true })).toBe(false);
    expect(register.Check({ selections: [{ ...row, condition: "refurbished" }], confirmed: true })).toBe(false);
    expect(register.Check({ selections: [{ variant_id: row.variant_id }], confirmed: true })).toBe(false);
    expect(register.Check({ selections: [row, { ...row }], confirmed: true })).toBe(false);
    expect(register.Check({ selections: [row, { ...row, condition: "used" }], confirmed: true })).toBe(true);
    for (const availability of ["available", "unknown", "unavailable"])
      expect(register.Check({ selections: [{ ...row, availability }], confirmed: true }), availability).toBe(true);
    expect(register.Check({ selections: [{ ...row, availability: "in_stock" }], confirmed: true })).toBe(false);
    expect(register.Check({ selections: [{ ...row, quantity: 3 }], confirmed: true })).toBe(false);
    const change = Schema.Compile(BranchProductChanges);
    const pause = { action: "pause", registration_id: "bpr_1", expected_version: 1 };
    expect(change.Check({ changes: [pause], confirmed: true })).toBe(true);
    expect(change.Check({ changes: [pause], confirmed: false })).toBe(false);
    expect(change.Check({ changes: [pause, { ...pause }], confirmed: true })).toBe(false);
    expect(change.Check({ changes: [{ ...pause, action: "remove" }], confirmed: true })).toBe(true);
    expect(change.Check({ changes: [{ ...pause, action: "delete" }], confirmed: true })).toBe(false);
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

  it("confirm a price only on the lines chosen, one to 50, each in stock at a whole amount or unavailable, at the version read (spec §6; T2, T32, T54)", () => {
    const confirm = Schema.Compile(BranchPriceConfirmation);
    const row = { availability: "in_stock", variant_id: "var_riz", expected_version: 0, amount_xof: 14_000 };
    const gone = { availability: "unavailable", variant_id: "var_huile", expected_version: 3 };
    expect(confirm.Check({ prices: [row, gone] })).toBe(true);
    expect(confirm.Check({ prices: [] })).toBe(false);
    const rows = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ ...row, variant_id: `var_${String(i)}` }));
    expect(confirm.Check({ prices: rows(50) })).toBe(true);
    expect(confirm.Check({ prices: rows(51) })).toBe(false);
    for (const amount_xof of [0, -500, 14_000.5, "14000", undefined])
      expect(confirm.Check({ prices: [{ ...row, amount_xof }] }), String(amount_xof)).toBe(false);
    // No time from the shop's phone, and no price on what isn't there (T1).
    expect(confirm.Check({ prices: [{ ...row, confirmed_at: "2026-12-02T08:40:00Z" }] })).toBe(false);
    expect(confirm.Check({ prices: [{ ...gone, amount_xof: 5_500 }] })).toBe(false);
    expect(confirm.Check({ prices: [{ ...row, expected_version: undefined }] })).toBe(false);
    expect(confirm.Check({ prices: [{ ...row, expected_version: -1 }] })).toBe(false);
    expect(confirm.Check({ prices: [{ ...row, availability: "unknown" }] })).toBe(false);
    // A line never priced has nothing to take down.
    expect(confirm.Check({ prices: [{ ...gone, expected_version: 0 }] })).toBe(false);
  });

  it("take a variant with one or both conditions, attributes typed and keyed as the schema keys them, and one image choice (T64; FQ56)", () => {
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
    expect(create.Check({ ...variant, image: { source: "library", image_id: "img_ecranor_43ex1" } })).toBe(true);
    expect(create.Check({ ...variant, image: { source: "placeholder" } })).toBe(true);
    expect(create.Check({ ...variant, image: { source: "library" } })).toBe(false);
    expect(create.Check({ ...variant, image: { source: "placeholder", image_id: "img_ecranor_43ex1" } })).toBe(false);
    expect(create.Check({ ...variant, image_id: "img_ecranor_43ex1" })).toBe(false);
    // A version change takes every field a draft may correct; after publication the server refuses a
    // material one with MATERIAL_CHANGE, which no schema can know.
    const change = Schema.Compile(CatalogVersionChange);
    expect(change.Check({ aliases: ["télé 43"] })).toBe(true);
    expect(change.Check({ brand: "Écranor", model: "43EX2", pack: { count: 2 } })).toBe(true);
    expect(change.Check({})).toBe(false);
    expect(change.Check({ family_id: "prd_smart_tv_32" })).toBe(false);
    expect(change.Check({ conditions: [] })).toBe(false);
  });

  it("take a schema's attribute by its type: choices only for a choice, a unit and an order only for a number (cat §3.1)", () => {
    const draft = Schema.Compile(CategorySchemaDraft);
    const base = { key: "resolution", label: "Résolution", required: false, on_card: false, comparison: "equal" };
    const choices = [
      { value: "hd", label: "HD" },
      { value: "full_hd", label: "Full HD" },
    ];
    expect(draft.Check({ attributes: [{ ...base, type: "choice", choices }] })).toBe(true);
    expect(draft.Check({ attributes: [{ ...base, type: "choice" }] })).toBe(false);
    expect(draft.Check({ attributes: [{ ...base, type: "choice", choices: choices.slice(0, 1) }] })).toBe(false);
    expect(draft.Check({ attributes: [{ ...base, type: "choice", choices, comparison: "at_least" }] })).toBe(false);
    const screen = { ...base, key: "ecran_pouces", label: "Écran", type: "number", unit: "pouces" };
    expect(draft.Check({ attributes: [{ ...screen, comparison: "at_least" }] })).toBe(true);
    expect(draft.Check({ attributes: [{ ...screen, choices }] })).toBe(false);
    expect(draft.Check({ attributes: [{ ...base, key: "wifi", type: "boolean" }] })).toBe(true);
    expect(draft.Check({ attributes: [{ ...base, key: "wifi", type: "boolean", unit: "oui" }] })).toBe(false);
  });

  it("approve an exact image only for the one variant it shows, and count only in Mes zones and a request's added zones (T71; ai §7.3)", () => {
    const decision = Schema.Compile(CatalogImageDecision);
    const approve = {
      outcome: "approve",
      rights_basis: "owned",
      source: "Photographie Mon Bro",
      alt_text: "Téléviseur Écranor 43EX1, vu de face",
      identity_checked: true,
    };
    expect(decision.Check({ ...approve, shows: { kind: "exact", variant_id: "var_ecranor_43ex1" } })).toBe(true);
    expect(decision.Check({ ...approve, shows: { kind: "representative" } })).toBe(true);
    expect(decision.Check({ ...approve, shows: { kind: "exact" } })).toBe(false);
    expect(decision.Check({ ...approve, kind: "exact" })).toBe(false);
    expect(decision.Check({ outcome: "reject", reason: "Un numéro de téléphone est visible." })).toBe(true);
    const counts = Schema.Compile(CatalogCountsRequest);
    const zones = (n: number) => Array.from({ length: n }, (_, i) => `zon_${String(i)}`);
    expect(counts.Check({ entry_ids: ["var_ecranor_43ex1"] })).toBe(true);
    expect(counts.Check({ entry_ids: ["var_ecranor_43ex1"], extra_zone_ids: zones(200) })).toBe(true);
    expect(counts.Check({ entry_ids: ["var_ecranor_43ex1"], extra_zone_ids: zones(201) })).toBe(false);
    expect(counts.Check({ entry_ids: ["var_ecranor_43ex1"], zone_ids: zones(1) })).toBe(false);
    expect(counts.Check({ entry_ids: zones(21) })).toBe(false);
  });

  it("say Le Prix du Jour or a Plan d'achat on a suggestion made there, never on its correction (FQ68; B32; T66)", () => {
    const create = Schema.Compile(CatalogSuggestionCreate);
    const suggested = { product_name: "Riz étuvé, sac de 5 kg" };
    expect(create.Check(suggested)).toBe(true);
    expect(create.Check({ ...suggested, feature: "daily_prices" })).toBe(true);
    expect(create.Check({ ...suggested, feature: "buying_plans" })).toBe(true);
    // Trouve-moi ça says nothing, and no other feature takes a suggestion.
    expect(create.Check({ ...suggested, feature: "requests" })).toBe(false);
    const answer = Schema.Compile(CatalogSuggestionAnswer);
    expect(answer.Check({ message: "Le sac de 5 kg.", suggested })).toBe(true);
    expect(answer.Check({ message: "Le sac de 5 kg.", suggested: { ...suggested, feature: "daily_prices" } })).toBe(
      false,
    );
  });

  it("publish a request by catalog identity, with typed requirements, a whole budget and at most 200 added zones (spec §4; ai §5.1; T8, T64)", () => {
    const create = Schema.Compile(IntentCreate);
    const request = {
      product: { entry_id: "prd_smart_tv_43", version: 2 },
      requirements: [
        { type: "number", key: "ecran_pouces", importance: "required", source: "explicit", value: 43 },
        { type: "boolean", key: "wifi", importance: "preferred", source: "confirmed", value: true },
      ],
      condition: "new",
      quantity: 1,
      max_total_xof: 185000,
      description: "Pour le salon.",
      accepts_alternatives: false,
      warranty: "preferred",
    };
    expect(create.Check(request)).toBe(true);
    expect(create.Check({ ...request, extra_zone_ids: ["zone_pissy"], photo_upload_ids: ["upl_tv43_reference"] })).toBe(
      true,
    );
    // The product by its catalog id and version, never free text in its place (T64).
    expect(create.Check({ ...request, product: { entry_id: "prd_smart_tv_43" } })).toBe(false);
    expect(create.Check({ ...request, product: { title: "Télé 43 pouces", version: 2 } })).toBe(false);
    // A product the catalog doesn't know is said in the buyer's own words, apart, for a category's shops (ADR-094).
    expect(create.Check({ ...request, category_id: "cat_tv" })).toBe(true);
    expect(create.Check({ ...request, product: undefined, wanted: "Support mural", category_id: "cat_tv" })).toBe(true);
    expect(create.Check({ ...request, wanted: "" })).toBe(false);
    expect(create.Check({ ...request, wanted: " Support mural" })).toBe(false);
    expect(create.Check({ ...request, wanted: "a".repeat(101) })).toBe(false);
    expect(create.Check({ ...request, category: "cat_tv" })).toBe(false);
    // A requirement's value has its attribute's type; an inferred source waits for Stage 2A.
    const [screen] = request.requirements;
    expect(create.Check({ ...request, requirements: [{ ...screen, value: "43" }] })).toBe(false);
    expect(create.Check({ ...request, requirements: [{ ...screen, type: "choice" }] })).toBe(false);
    expect(create.Check({ ...request, requirements: [{ ...screen, source: "inferred" }] })).toBe(false);
    expect(create.Check({ ...request, requirements: [{ ...screen, comparison: "at_least" }] })).toBe(false);
    // The budget is whole F CFA and above zero (T32).
    expect(create.Check({ ...request, max_total_xof: 185000.5 })).toBe(false);
    expect(create.Check({ ...request, max_total_xof: 0 })).toBe(false);
    const zones = (n: number) => Array.from({ length: n }, (_, i) => `zone_${String(i)}`);
    expect(create.Check({ ...request, extra_zone_ids: zones(201) })).toBe(false);
    expect(create.Check({ ...request, zone_ids: zones(1) })).toBe(false);
    expect(create.Check({ ...request, photo_upload_ids: zones(5) })).toBe(false);
    expect(create.Check({ ...request, quantity: 0 })).toBe(false);
    // An edit names at least one field, and zones are only ever added.
    const change = Schema.Compile(IntentChange);
    expect(change.Check({ max_total_xof: 175000 })).toBe(true);
    expect(change.Check({ extra_zone_ids: ["zone_pissy"] })).toBe(true);
    expect(change.Check({})).toBe(false);
    expect(change.Check({ zone_ids: ["zone_pissy"] })).toBe(false);
  });

  it("answer a lead from one of the branch's registrations, in whole F CFA, for the revision read (spec §5; cat §7; T26, T32)", () => {
    const create = Schema.Compile(OfferCreate);
    const terms = {
      intent_revision: 1,
      quantity: 1,
      unit_price_xof: 165000,
      fees: [{ label: "Installation", amount_xof: 5000 }],
      valid_until: "2026-12-12T18:00:00Z",
      warranty_months: 12,
    };
    const offer = { branch_id: "br_boutique_a_gounghin", registration_id: "bpr_boutique_a_ecranor_new", ...terms };
    expect(create.Check(offer)).toBe(true);
    expect(create.Check({ ...offer, registration_id: undefined })).toBe(false);
    expect(create.Check({ ...offer, variant_id: "var_ecranor_43ex1" })).toBe(false);
    expect(create.Check({ ...offer, intent_revision: undefined })).toBe(false);
    expect(create.Check({ ...offer, unit_price_xof: 165000.5 })).toBe(false);
    expect(create.Check({ ...offer, fees: [{ label: "Livraison", amount_xof: 0 }] })).toBe(false);
    expect(create.Check({ ...offer, fees: Array.from({ length: 6 }, () => terms.fees[0]) })).toBe(false);
    expect(create.Check({ ...offer, total_xof: 170000 })).toBe(false);
    // The quantity is stated, as spec §28 lists it; the server holds it to the revision's (spec §5).
    const unstated: Record<string, unknown> = { ...offer };
    delete unstated.quantity;
    expect(create.Check(unstated)).toBe(false);
    expect(create.Check({ ...offer, quantity: 0 })).toBe(false);
    // A revision restates every term, for the request's current revision; it can't move branch.
    const revise = Schema.Compile(OfferRevise);
    expect(revise.Check({ ...terms, intent_revision: 2 })).toBe(true);
    expect(revise.Check({ ...terms, branch_id: "br_boutique_a_gounghin" })).toBe(false);
    expect(revise.Check({ unit_price_xof: 160000 })).toBe(false);
  });

  it("write a message as the buyer, or as the branch it names, never as a named person (spec §5; T10, T20; FQ48)", () => {
    const message = Schema.Compile(ThreadMessageCreate);
    expect(message.Check({ body: "Merci, je passe demain matin." })).toBe(true);
    expect(message.Check({ body: "Il est en boutique.", branch_id: "br_boutique_a_gounghin" })).toBe(true);
    expect(message.Check({ body: "" })).toBe(false);
    expect(message.Check({ body: "x".repeat(1001) })).toBe(false);
    expect(message.Check({ body: "Bonjour", author: "branch" })).toBe(false);
    expect(message.Check({ body: "Bonjour", author_name: "Awa" })).toBe(false);
  });

  it("ask for a price, answer one buyer, watch and keep, in whole amounts and with no time from the phone (spec §6, §20; T1, T32, T54)", () => {
    const ask = Schema.Compile(PriceInquiryCreate);
    const asked = { variant_id: "var_riz_parfume_marque_du_marche_25kg", zone_ids: ["zone_gounghin", "zone_pissy"] };
    for (const check of [ask, Schema.Compile(PriceInquiryCountRequest)]) {
      expect(check.Check(asked)).toBe(true);
      expect(check.Check({ ...asked, zone_ids: [] })).toBe(false);
      expect(check.Check({ ...asked, zone_ids: ["zone_pissy", "zone_pissy"] })).toBe(false);
      expect(check.Check({ ...asked, zone_ids: Array.from({ length: 201 }, (_, i) => `zone_${String(i)}`) })).toBe(
        false,
      );
      expect(check.Check({ ...asked, max_total_xof: 14_000 })).toBe(false);
    }
    const answer = Schema.Compile(PriceAnswerCreate);
    const given = { amount_xof: 13_800, expected_version: 0 };
    expect(answer.Check(given)).toBe(true);
    for (const amount_xof of [0, -1, 13_800.5]) expect(answer.Check({ ...given, amount_xof })).toBe(false);
    expect(answer.Check({ amount_xof: 13_800 })).toBe(false);
    expect(answer.Check({ ...given, expires_at: "2026-12-04T10:30:00Z" })).toBe(false);
    expect(answer.Check({ ...given, publish: true })).toBe(false);
    const alert = Schema.Compile(PriceAlertCreate);
    expect(alert.Check({ ...asked, target_xof: 13_500 })).toBe(true);
    expect(alert.Check({ ...asked, target_xof: 0 })).toBe(false);
    expect(alert.Check({ ...asked, target_xof: 13_500, quantity: 2 })).toBe(false);
    const change = Schema.Compile(PriceAlertUpdate);
    expect(change.Check({ paused: true })).toBe(true);
    expect(change.Check({ renew: true, target_xof: 13_000 })).toBe(true);
    expect(change.Check({ renew: false })).toBe(false);
    expect(change.Check({})).toBe(false);
    expect(change.Check({ expires_at: "2027-01-30T10:00:00Z" })).toBe(false);
    const keep = Schema.Compile(FavouriteCreate);
    expect(keep.Check({ type: "pack", variant_id: asked.variant_id })).toBe(true);
    expect(keep.Check({ type: "shop", public_id: "bq_7Rk2Lm9Xa4" })).toBe(true);
    expect(keep.Check({ type: "shop", variant_id: asked.variant_id })).toBe(false);
    expect(keep.Check({ type: "plan", plan_id: "plan_1" })).toBe(false);
    const found = Schema.Compile(PriceCheckRecord);
    expect(found.Check({ outcome: "honoured" })).toBe(true);
    expect(found.Check({ outcome: "different_amount", note: "14 800 F demandés à la caisse." })).toBe(true);
    expect(found.Check({ outcome: "closed" })).toBe(false);
    expect(found.Check({ outcome: "unavailable", note: " " })).toBe(false);
  });

  it("reserve an offer at the version reviewed, naming its branch, variant, quantity and accepted total (spec §14, §28; T27)", () => {
    const reserve = Schema.Compile(ReservationCreate);
    const ok = {
      source: { type: "offer", offer_id: "off_tv43_boutique_a", offer_version: 2 },
      branch_id: "br_boutique_a_gounghin",
      variant_id: "var_ecranor_43ex1",
      quantity: 1,
      accepted_total_xof: 165_000,
    };
    expect(reserve.Check(ok)).toBe(true);
    // The branch is optional since a price names its own; the API requires it with an offer (INVALID_REQUEST).
    for (const field of ["source", "variant_id", "quantity", "accepted_total_xof"]) {
      const without = Object.fromEntries(Object.entries(ok).filter(([name]) => name !== field));
      expect(reserve.Check(without), field).toBe(false);
    }
    expect(reserve.Check({ ...ok, source: { ...ok.source, offer_version: 0 } })).toBe(false);
    expect(reserve.Check({ ...ok, source: { type: "retail_quote", quote_id: "q_1", quote_version: 1 } })).toBe(false);
    expect(reserve.Check({ ...ok, source: { ...ok.source, unit_price_xof: 160_000 } })).toBe(false);
    expect(reserve.Check({ ...ok, quantity: 0 })).toBe(false);
    expect(reserve.Check({ ...ok, accepted_total_xof: 0 })).toBe(false);
    expect(reserve.Check({ ...ok, accepted_total_xof: 165_000.5 })).toBe(false);
    expect(reserve.Check({ ...ok, max_total_xof: 185_000 })).toBe(false);
  });

  it("reserve at a day's price or a private answer at the version read, one source's fields at a time (spec §9, §14; T2, T11, T18; ADR-072)", () => {
    const reserve = Schema.Compile(ReservationCreate);
    const terms = { variant_id: "var_huile_5l", quantity: 1, accepted_total_xof: 6_500 };
    const price = { type: "daily_price", price_id: "prc_1", price_version: 3 };
    const answer = { type: "price_answer", answer_id: "pra_1", answer_version: 1 };
    expect(reserve.Check({ source: price, ...terms })).toBe(true);
    expect(reserve.Check({ source: { ...price, accepted_zone_id: "zone_tampouy" }, ...terms })).toBe(true);
    expect(reserve.Check({ source: answer, ...terms })).toBe(true);
    expect(reserve.Check({ source: { type: "daily_price", price_id: "prc_1" }, ...terms })).toBe(false);
    expect(reserve.Check({ source: { ...answer, accepted_zone_id: "zone_tampouy" }, ...terms })).toBe(false);
    expect(reserve.Check({ source: { ...price, answer_id: "pra_1" }, ...terms })).toBe(false);
    expect(reserve.Check({ source: { ...price, amount_xof: 6_500 }, ...terms })).toBe(false);
    expect(reserve.Check({ source: { ...price, price_version: 0 }, ...terms })).toBe(false);
  });

  it("read back a reservation at a price without a request, an offer or a thread, and its receipt without a warranty (T72; ADR-072)", () => {
    const made = ["createReservation", "getReservation"].map((id) => SUCCESS_EXAMPLES[id]?.["at_a_price"]?.value);
    for (const value of made as JsonObject[]) {
      expect(value["source"]).toBe("daily_price");
      for (const field of ["intent_id", "offer_id", "offer_version", "thread_id"])
        expect(value).not.toHaveProperty(field);
      expect(value["total_xof"]).toBe((value["unit_price_xof"] as number) * (value["quantity"] as number));
    }
    const purchase = SUCCESS_EXAMPLES["getPurchase"]?.["at_a_price"]?.value as JsonObject;
    expect(purchase["receipt"]).toMatchObject({ total_xof: 28_000, fees: [] });
    expect(purchase["receipt"]).not.toHaveProperty("warranty_months");
  });

  it("confirm a handover with six digits, the balance the cashier confirmed and the shop's receipt number (spec §14, §28; T13, T25)", () => {
    const redeem = Schema.Compile(Redemption);
    const ok = { branch_id: "br_boutique_a_gounghin", code: "000000", expected_balance_xof: 165_000 };
    expect(redeem.Check(ok)).toBe(true);
    expect(redeem.Check({ ...ok, counter_receipt_reference: "F-0412" })).toBe(true);
    expect(redeem.Check({ ...ok, expected_balance_xof: 0 })).toBe(true);
    for (const code of ["00000", "0000000", "12a456", " 123456", "123 456"])
      expect(redeem.Check({ ...ok, code }), code).toBe(false);
    for (const field of ["branch_id", "code", "expected_balance_xof"]) {
      const without = Object.fromEntries(Object.entries(ok).filter(([name]) => name !== field));
      expect(redeem.Check(without), field).toBe(false);
    }
    expect(redeem.Check({ ...ok, expected_balance_xof: -1 })).toBe(false);
    expect(redeem.Check({ ...ok, counter_receipt_reference: "N° 412" })).toBe(true);
    expect(redeem.Check({ ...ok, counter_receipt_reference: "" })).toBe(false);
    expect(redeem.Check({ ...ok, counter_receipt_reference: " F-0412" })).toBe(false);
    expect(redeem.Check({ ...ok, counter_receipt_reference: "x".repeat(41) })).toBe(false);
    expect(redeem.Check({ ...ok, reservation_id: "res_tv43_a" })).toBe(false);
  });

  it("review a purchase with five ratings kept apart, each a whole 1 to 5, and respond or report as the branch the path names (spec §20; T20; FQ44)", () => {
    const create = Schema.Compile(ReviewCreate);
    const ratings = { price_compliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 };
    expect(create.Check(ratings)).toBe(true);
    expect(create.Check({ ...ratings, text: "Téléviseur conforme." })).toBe(true);
    for (const key of Object.keys(ratings)) {
      const without = Object.fromEntries(Object.entries(ratings).filter(([name]) => name !== key));
      expect(create.Check(without), key).toBe(false);
      for (const value of [0, 6, 4.5])
        expect(create.Check({ ...ratings, [key]: value }), `${key} ${String(value)}`).toBe(false);
    }
    expect(create.Check({ ...ratings, text: "" })).toBe(false);
    expect(create.Check({ ...ratings, text: "x".repeat(501) })).toBe(false);
    expect(create.Check({ ...ratings, author_name: "Ben" })).toBe(false);
    // The branch is named by the path (T20), never again in the body.
    const respond = Schema.Compile(ReviewResponseCreate);
    expect(respond.Check({ text: "Merci." })).toBe(true);
    expect(respond.Check({ branch_id: "br_boutique_a_gounghin", text: "Merci." })).toBe(false);
    expect(respond.Check({ text: "" })).toBe(false);
    const report = Schema.Compile(ReportCreate);
    expect(report.Check({ reason: "abusive" })).toBe(true);
    expect(report.Check({ reason: "unfavourable" })).toBe(false);
  });

  it("open a case with a statement and at most five photos, add to it with text or photos, and act on it one step at a time (spec §17; B30, S04)", () => {
    const create = Schema.Compile(SupportCaseCreate);
    const ok = {
      kind: "pickup_problem",
      subject: { type: "reservation", id: "res_debby_a" },
      statement: "Le produit présenté ne correspond pas à l’offre.",
      photo_upload_ids: ["upl_case_debby_1"],
    };
    expect(create.Check(ok)).toBe(true);
    expect(create.Check({ kind: "deletion_request", statement: "Je veux supprimer mon compte." })).toBe(true);
    // A recovery is Studio's to open: the buyer who lost their number can't sign in.
    expect(create.Check({ ...ok, kind: "account_recovery" })).toBe(false);
    expect(create.Check({ ...ok, statement: undefined })).toBe(false);
    expect(create.Check({ ...ok, photo_upload_ids: [] })).toBe(false);
    expect(create.Check({ ...ok, photo_upload_ids: ["a", "b", "c", "d", "e", "f"] })).toBe(false);
    expect(create.Check({ ...ok, photo_upload_ids: ["a", "a"] })).toBe(false);
    expect(create.Check({ ...ok, subject: { type: "offer", id: "off_tv43_boutique_a" } })).toBe(false);
    const add = Schema.Compile(SupportCaseMessageCreate);
    expect(add.Check({ text: "La boutique m’a proposé un autre modèle." })).toBe(true);
    expect(add.Check({ photo_upload_ids: ["upl_case_debby_1"] })).toBe(true);
    expect(add.Check({})).toBe(false);
    // Support takes, notes and writes; deciding is apart, an admin's (FQ71).
    const act = Schema.Compile(StudioSupportCaseAction);
    expect(act.Check({ action: "take" })).toBe(true);
    expect(act.Check({ action: "note", text: "Boutique appelée." })).toBe(true);
    expect(act.Check({ action: "message", text: "Nous avons demandé des précisions." })).toBe(true);
    const resolve = {
      action: "resolve",
      outcome: "reservation_cancelled",
      message: "Ta réservation est annulée.",
      reason: "Photo et déclaration concordantes.",
    };
    expect(act.Check(resolve)).toBe(false);
    expect(act.Check({ action: "answer_appeal", message: "Décision maintenue.", reason: "Rien de nouveau." })).toBe(
      false,
    );
    expect(act.Check({ action: "close" })).toBe(false);
    const decide = Schema.Compile(StudioSupportCaseDecision);
    expect(decide.Check(resolve)).toBe(true);
    // A resolution always says what the buyer reads and why, apart.
    expect(decide.Check({ action: "resolve", outcome: "closed", message: "Dossier clos." })).toBe(false);
    expect(decide.Check({ action: "resolve", outcome: "refunded", message: "x", reason: "y" })).toBe(false);
    expect(decide.Check({ action: "answer_appeal", message: "Décision maintenue.", reason: "Rien de nouveau." })).toBe(
      true,
    );
    expect(decide.Check({ action: "take" })).toBe(false);
    // The buyer's history never carries an internal note or an account action; Studio's does.
    const at = "2026-12-03T11:30:00Z";
    const buyerEvent = Schema.Compile(SupportEvent);
    const studioEvent = Schema.Compile(StudioSupportEvent);
    expect(buyerEvent.Check({ kind: "taken", at })).toBe(true);
    for (const kind of ["note", "account_action"]) {
      expect(buyerEvent.Check({ kind, at }), kind).toBe(false);
      expect(studioEvent.Check({ kind, at }), kind).toBe(true);
    }
    // Dismissing names the open reports the operator read, so one that came since isn't dismissed unread.
    const dismiss = Schema.Compile(StudioIntentDismissal);
    expect(dismiss.Check({ report_ids: ["rpt_int_tv43_c"], reason: "Demande conforme au catalogue." })).toBe(true);
    expect(dismiss.Check({ reason: "Demande conforme au catalogue." })).toBe(false);
    expect(dismiss.Check({ report_ids: [], reason: "Demande conforme au catalogue." })).toBe(false);
    expect(dismiss.Check({ report_ids: ["a", "a"], reason: "Demande conforme au catalogue." })).toBe(false);
  });

  it("take a buyer's own photo as JPEG or PNG up to 10 MB, for a request or a support case (spec §4; T14)", () => {
    const upload = Schema.Compile(BuyerUploadCreate);
    const photo = { purpose: "request_photo", content_type: "image/jpeg", byte_size: 2_400_000 };
    expect(upload.Check(photo)).toBe(true);
    expect(upload.Check({ ...photo, purpose: "case_evidence", content_type: "image/png" })).toBe(true);
    expect(upload.Check({ ...photo, purpose: "verification_document" })).toBe(false);
    expect(upload.Check({ ...photo, purpose: "offer_photo" })).toBe(false);
    expect(upload.Check({ ...photo, content_type: "application/pdf" })).toBe(false);
    expect(upload.Check({ ...photo, byte_size: 10_000_001 })).toBe(false);
    expect(upload.Check({ ...photo, merchant_id: "mer_boutique_a" })).toBe(false);
  });

  it("invite only to a role below owner, at one branch (spec §18)", () => {
    expect(invite.Check({ phone: "+22600000005", role: "cashier", branch_id: "br_boutique_awa_pissy" })).toBe(true);
    expect(invite.Check({ phone: "+22600000005", role: "owner", branch_id: "br_boutique_awa_pissy" })).toBe(false);
    expect(invite.Check({ phone: "+22600000005", role: "cashier" })).toBe(false);
  });
});

describe("Stage 2A's guidance, voice and Studio's AI pages (ai §3, §11, §13, §17; T8, T57, T66 to T70)", () => {
  const answering = (schema: string) => OPERATIONS.filter((op) => "json" in op.ok && metaOf(op.ok.json)?.id === schema);
  const sessions = [
    "IntentGuidance",
    "ProductSelectionGuidance",
    "OfferGuidance",
    "DailyPriceGuidance",
    "CampaignGuidance",
  ];
  const reachedFrom = (schema: string): string[] => {
    const seen = new Set<string>();
    properties({ $ref: `#/components/schemas/${schema}` }, seen);
    return [...seen];
  };

  it("answer each mode's session on that mode's own paths alone, signed in, for no guest or Studio (T66)", () => {
    const tail = "(?:\\/\\{guidance_id\\}(?:\\/(?:messages|answers|discard))?)?";
    const modes: Record<string, { mode: string; path: RegExp }> = {
      IntentGuidance: { mode: "individual_search", path: new RegExp(`^\\/v1\\/intent-guidance${tail}$`, "u") },
      ProductSelectionGuidance: {
        mode: "merchant_product_selection",
        path: new RegExp(`^\\/v1\\/branches\\/\\{branch_id\\}\\/product-guidance${tail}$`, "u"),
      },
      OfferGuidance: {
        mode: "merchant_private_offer",
        path: /^\/v1\/branches\/\{branch_id\}\/(?:leads\/\{intent_id\}\/offer-guidance|offer-guidance\/\{guidance_id\}(?:\/(?:messages|answers|discard))?)$/u,
      },
      DailyPriceGuidance: {
        mode: "daily_price_search",
        path: new RegExp(`^\\/v1\\/daily-price-guidance${tail}$`, "u"),
      },
      CampaignGuidance: {
        mode: "merchant_offering_plan_creation",
        path: new RegExp(`^\\/v1\\/branches\\/\\{branch_id\\}\\/campaign-guidance${tail}$`, "u"),
      },
    };
    expect(Object.keys(modes).sort()).toEqual([...sessions].sort());
    for (const [schema, { mode, path }] of Object.entries(modes)) {
      const ops = answering(schema);
      // A plan's terms are corrected on M13's own fields, which stay on the phone: it alone takes no tap.
      const taps = schema === "CampaignGuidance" ? [] : ["post"];
      expect(ops.map((op) => op.method).sort(), schema).toEqual(["get", ...taps, "post", "post", "post"]);
      expect(ops.filter((op) => op.path.endsWith("/answers")).length, schema).toBe(taps.length);
      for (const op of ops) {
        expect(op.path, op.id).toMatch(path);
        expect(op.public, op.id).toBeUndefined();
        expect(op.studioRoles, op.id).toBeUndefined();
      }
      // The mode is the route's: a constant of the answer, never a field of a body.
      expect(((schemas[schema] as JsonObject).properties as JsonObject).mode, schema).toEqual(
        expect.objectContaining({ const: mode }),
      );
      // And no session reaches another's terms.
      const reached = reachedFrom(schema);
      for (const other of sessions.filter((name) => name !== schema)) expect(reached, schema).not.toContain(other);
    }
    expect(reachedFrom("IntentGuidance")).toContain("IntentGuidanceTerms");
    expect(reachedFrom("ProductSelectionGuidance")).not.toContain("IntentGuidanceTerms");
    expect(reachedFrom("OfferGuidance")).not.toContain("IntentGuidanceTerms");
  });

  it("give Le Prix du Jour's search its filters and the followed packs alone: no amount, condition or quantity a model could have said, and no way to reserve, ask or watch (ai §8.1; T10, T66, T67)", () => {
    const reached = reachedFrom("DailyPriceGuidance");
    // The shops' prices come through the comparison's own list, and from nowhere else.
    expect(reached).toContain("DailyProduct");
    for (const other of ["IntentGuidanceTerms", "OfferGuidanceDraft", "SelectionFilters", "BranchRef", "CatalogEntry"])
      expect(reached, other).not.toContain(other);
    const own = (name: string) => Object.keys((schemas[name] as JsonObject).properties as JsonObject).sort();
    expect(own("DailyPriceFilters")).toEqual([
      "attributes",
      "brand",
      "category",
      "grade",
      "name",
      "size",
      "unknown_keys",
    ]);
    const money = (name: string) =>
      properties({ $ref: `#/components/schemas/${name}` }).filter((field) =>
        /_xof$|price|amount|budget|lowest/u.test(field.split(".").pop() ?? ""),
      );
    expect(money("DailyPriceFilters")).toEqual([]);
    expect(money("DailyPriceGuidance").sort()).toEqual(["DailyPrice.amount_xof", "DailyProduct.lowest"]);
    // A pack isn't a tap: the buyer opens its comparison themselves.
    const tap = Schema.Compile(DailyPriceAnswer);
    expect(tap.Check({ kind: "category", category_id: "cat_alimentation" })).toBe(true);
    expect(tap.Check({ kind: "brand", brand: "Marque du Marché" })).toBe(true);
    expect(tap.Check({ kind: "confirm" })).toBe(true);
    expect(tap.Check({ kind: "confirm", name: "riz" })).toBe(false);
    expect(tap.Check({ kind: "name", name: "riz" })).toBe(true);
    expect(tap.Check({ kind: "name", name: " riz" })).toBe(false);
    expect(tap.Check({ kind: "grade", grade: "parfumé" })).toBe(true);
    expect(tap.Check({ kind: "size", size: { value: 25, unit: "kg" } })).toBe(true);
    expect(tap.Check({ kind: "size", size: { value: 0, unit: "kg" } })).toBe(false);
    expect(tap.Check({ kind: "size", size: { value: 25, unit: "sac" } })).toBe(false);
    expect(tap.Check({ kind: "unknown", key: "wifi" })).toBe(true);
    for (const field of ["name", "brand", "grade", "size"])
      expect(tap.Check({ kind: "clear", field }), field).toBe(true);
    expect(tap.Check({ kind: "clear", field: "condition" })).toBe(false);
    expect(tap.Check({ kind: "condition", condition: "used" })).toBe(false);
    expect(tap.Check({ kind: "product", entry_id: "var_riz" })).toBe(false);
    expect(tap.Check({ kind: "zones", zone_ids: ["zone_pissy"] })).toBe(false);
    // The zones come with the session's start: at least one, and no category.
    const start = Schema.Compile(DailyPriceGuidanceCreate);
    expect(start.Check({ zone_ids: ["zone_pissy"] })).toBe(true);
    expect(start.Check({ zone_ids: [] })).toBe(false);
    expect(start.Check({})).toBe(false);
    expect(start.Check({ zone_ids: ["zone_pissy"], category_id: "cat_alimentation" })).toBe(false);
  });

  it("ask a brand, a grade or a size only in Le Prix du Jour's examples, from its packs' own, and name as choices only packs shown (ai §8.1)", () => {
    const asked = new Set<string>();
    for (const [id, examples] of Object.entries(SUCCESS_EXAMPLES))
      for (const { value, summary } of Object.values(examples)) {
        const session = value as JsonObject;
        const step = (session["step"] ?? {}) as JsonObject;
        const question = step["question"] as string | undefined;
        const own = question === "choose_brand" || question === "choose_grade" || question === "choose_size";
        expect(step["names"] !== undefined, `${id} ${summary}`).toBe(own && question !== "choose_size");
        expect(step["sizes"] !== undefined, `${id} ${summary}`).toBe(question === "choose_size");
        if (!own) continue;
        asked.add(question);
        expect(session["mode"], id).toBe("daily_price_search");
        expect(step["component"], id).toBe("choose_value");
        const packs = (session["candidates"] as JsonObject[]).map((pack) => pack["variant"] as JsonObject);
        if (question === "choose_size") {
          const sizes = packs.map((pack) => ((pack["pack"] as JsonObject)["size"] as JsonObject)["value"] as number);
          const offered = (step["sizes"] as JsonObject[]).map((size) => size["value"]);
          expect(offered, summary).toEqual([...new Set(sizes)].sort((a, b) => a - b));
        } else {
          const names = packs.map((pack) => pack[question === "choose_brand" ? "brand" : "grade"] as string);
          expect(step["names"], summary).toEqual([...new Set(names)].sort());
        }
      }
    expect([...asked].sort()).toEqual(["choose_brand", "choose_size"]);
    // While values wait for a tap, only what the others find is shown: none when every one waits.
    const spoken = SUCCESS_EXAMPLES["sendDailyPriceGuidanceMessage"]?.["spoken"]?.value as JsonObject;
    expect((spoken["step"] as JsonObject)["question"]).toBe("confirm_values");
    expect(spoken["candidates"]).toEqual([]);
    for (const example of [
      "createDailyPriceGuidance",
      "getDailyPriceGuidance",
      "sendDailyPriceGuidanceMessage",
      "answerDailyPriceGuidance",
    ])
      for (const { value, summary } of Object.values(SUCCESS_EXAMPLES[example] ?? {})) {
        const session = value as JsonObject;
        const packs = session["candidates"] as JsonObject[];
        const priced = packs.map((pack) => pack["lowest"] !== undefined);
        // Those with a price first, then by title, as `listDailyProducts` lists them.
        expect(priced, summary).toEqual([...priced].sort((a, b) => Number(b) - Number(a)));
        const ids = packs.map((pack) => (pack["variant"] as JsonObject)["id"]);
        const chosen = (session["step"] as JsonObject)["entry_ids"];
        if (chosen !== undefined) expect(chosen, summary).toEqual(ids);
      }
  });

  it("give a shop's session on a lead its own fields alone: no budget, buyer, requirement, note or fees (T8, T10, T67, T68)", () => {
    const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
    expect(properties({ $ref: "#/components/schemas/OfferGuidance" }).sort()).toEqual(
      [
        ...of("OfferGuidance", [
          "id",
          "version",
          "status",
          "step",
          "voice_available",
          "messages_left",
          "created_at",
          "expires_at",
          "server_time",
          "mode",
          "branch",
          "intent_id",
          "intent_revision",
          "draft",
        ]),
        ...of("GuidanceStep", [
          "component",
          "question",
          "reason",
          "attribute_key",
          "option_values",
          "category_ids",
          "entry_ids",
          "registration_ids",
          "skippable",
        ]),
        ...of("BranchRef", ["id", "merchant_id", "name", "zone"]),
        ...of("ZoneRef", ["id", "name"]),
        ...of("OfferGuidanceDraft", [
          "registration_id",
          "value",
          "source",
          "confirmation_required",
          "unit_price_xof",
          "value",
          "source",
          "confirmation_required",
          "warranty_months",
          "value",
          "source",
          "confirmation_required",
          "valid_until",
          "value",
          "source",
          "confirmation_required",
        ]),
      ].sort(),
    );
    // A tap on M06's form names only those four values, and at least one.
    const answer = Schema.Compile(OfferGuidanceAnswer);
    expect(answer.Check({ unit_price_xof: 145_000 })).toBe(true);
    expect(answer.Check({})).toBe(false);
    expect(answer.Check({ unit_price_xof: 145_000.5 })).toBe(false);
    expect(answer.Check({ note: "Neuf, sous emballage" })).toBe(false);
    expect(answer.Check({ fees: [] })).toBe(false);
  });

  it("give a shop's words on a plan's terms M13's fields alone: no buyer, stock, other price or product (ai §10.1; T10, T67, T68)", () => {
    const own = (name: string) => Object.keys((schemas[name] as JsonObject).properties as JsonObject).sort();
    const terms = own("CampaignTerms");
    const heard = own("CampaignTermsHeard");
    // The page's end is an hour of a day, each heard by itself; the opening and the end of cancellations never are, nor is
    // the starting price an older app may still send (ADR-107), or how many pieces one buyer may take (ADR-095).
    expect(heard.filter((field) => !terms.includes(field))).toEqual(["closes_on", "closes_time"]);
    expect(terms.filter((field) => !heard.includes(field))).toEqual([
      ...["cancel_before", "closes_at", "max_each", "opens_at", "starting_xof"],
    ]);
    expect([...((schemas["CampaignTermsHeardField"] as JsonObject)["enum"] as string[])].sort()).toEqual(heard);
    expect(own("CampaignGuidance")).toEqual(
      [
        "branch",
        "created_at",
        "expires_at",
        "heard",
        "id",
        "messages_left",
        "mode",

        "server_time",
        "status",
        "step",
        "unsure",
        "version",
        "voice_available",
      ].sort(),
    );
    const reached = reachedFrom("CampaignGuidance");
    for (const other of ["IntentGuidanceTerms", "OfferGuidanceDraft", "CampaignTerms", "CatalogEntry", "DailyProduct"])
      expect(reached, other).not.toContain(other);
  });

  it("take a message of at most 500 characters, and a tap as one closed answer of its kind (ai §4.2, §13.1; FQ98)", () => {
    const message = Schema.Compile(GuidanceMessageCreate);
    expect(message.Check({ text: "télé 43 pouces wifi" })).toBe(true);
    expect(message.Check({ text: "a".repeat(500) })).toBe(true);
    expect(message.Check({ text: "a".repeat(501) })).toBe(false);
    expect(message.Check({ text: " télé" })).toBe(false);
    expect(message.Check({ text: "télé", mode: "merchant_private_offer" })).toBe(false);
    const tap = Schema.Compile(IntentGuidanceAnswer);
    const value = { type: "number", key: "ecran_pouces", value: 43 };
    expect(tap.Check({ kind: "requirement", value, importance: "required" })).toBe(true);
    // The source is the server's to say: a tap is the person's choice or confirmation.
    expect(tap.Check({ kind: "requirement", value, importance: "required", source: "inferred" })).toBe(false);
    expect(tap.Check({ kind: "max_total_xof", max_total_xof: 185_000 })).toBe(true);
    expect(tap.Check({ kind: "max_total_xof", max_total_xof: 185_000.5 })).toBe(false);
    expect(tap.Check({ kind: "zones", zone_ids: ["zone_pissy"] })).toBe(false);
    expect(tap.Check({ kind: "clear", field: "requirement", key: "wifi" })).toBe(true);
  });

  it("issue a recording within 1 MB as Expo records it, and transcribe it for its owner alone, in the same answer (ai §11; T15, T70; FQ60)", () => {
    const recording = Schema.Compile(VoiceRecordingCreate);
    const ok = { content_type: "audio/mp4", byte_size: 480_000, duration_ms: 20_000 };
    expect(recording.Check(ok)).toBe(true);
    // Past 30 seconds is the server's AUDIO_TOO_LONG, not a malformed request.
    expect(recording.Check({ ...ok, duration_ms: 30_001 })).toBe(true);
    expect(recording.Check({ ...ok, byte_size: 1_000_001 })).toBe(false);
    expect(recording.Check({ ...ok, content_type: "audio/mpeg" })).toBe(false);
    expect(recording.Check({ ...ok, purpose: "request_photo" })).toBe(false);
    const transcribing = answering("VoiceTranscript");
    expect(transcribing.map((op) => op.id).sort()).toEqual([
      "transcribeDailyPriceGuidanceRecording",
      "transcribeIntentGuidanceRecording",
      "transcribeProductSelectionRecording",
    ]);
    for (const op of transcribing) {
      expect(op.method, op.id).toBe("post");
      expect(op.idempotent, op.id).toBe(true);
      expect(op.public, op.id).toBeUndefined();
      expect(op.studioRoles, op.id).toBeUndefined();
      expect(op.path, op.id).toMatch(/\/\{guidance_id\}\/recordings\/\{recording_id\}\/transcription$/u);
    }
    // No other AI answer carries a person's words: a session holds ids, values and keys (T67, T70).
    const aiFields = new Set<string>();
    for (const op of AI_OPERATIONS)
      if ("json" in op.ok)
        for (const p of properties({ $ref: `#/components/schemas/${metaOf(op.ok.json)?.id ?? ""}` })) aiFields.add(p);
    expect([...aiFields].filter((p) => /\.(?:text|words|message|transcript)$/u.test(p))).toEqual([
      "VoiceTranscript.text",
    ]);
  });

  it("give Studio's AI pages versions, counts and aggregates alone: no words, transcript, prompt, budget, person or provider secret (T57, T68)", () => {
    const studio = OPERATIONS.filter(
      (op) => "json" in op.ok && /^\/v1\/studio\/(?:ai\/|indexing-jobs|catalog-measures)/u.test(op.path),
    );
    expect(studio.length).toBe(14);
    const banned =
      /^(?:text|transcript|prompt|query|q|words|message|account|account_id|endpoint|api_key|phone|phone_suffix|buyer|intent_id|branch|branch_id)$|url$|uri$|secret|password|token(?!s$)|max_total|budget/iu;
    for (const op of studio) {
      const fields = properties({
        $ref: `#/components/schemas/${metaOf("json" in op.ok ? op.ok.json : undefined)?.id ?? ""}`,
      });
      expect(
        fields.filter((p) => banned.test(p.split(".").pop() ?? "")),
        op.id,
      ).toEqual([]);
    }
    // Money for Studio is US$ in whole micro-dollars, never F CFA (FQ95).
    for (const schema of ["StudioAiSpending", "StudioAiUsage"]) {
      const fields = properties({ $ref: `#/components/schemas/${schema}` });
      expect(
        fields.filter((p) => p.endsWith("_xof")),
        schema,
      ).toEqual([]);
      expect(fields.filter((p) => p.endsWith("_usd_micros")).length, schema).toBeGreaterThan(0);
    }
    // admin reads everything; finance the spending and the usage too, support the unmet searches (spec §32; FQ94).
    const roles = Object.fromEntries(studio.map((op) => [op.id, op.studioRoles]));
    const shared: Record<string, string[]> = {
      getStudioAiBudget: ["admin", "finance"],
      getStudioAiUsage: ["admin", "finance"],
      listStudioUnmetSearches: ["admin", "support"],
    };
    for (const [id, granted] of Object.entries(roles)) expect(granted, id).toEqual(shared[id] ?? ["admin"]);
  });

  it("give S02 / Indexation a retry with its reason, the jobs' counts apart and the reindex's progress (ai §17; F23 to F26)", () => {
    // Relancer takes a reason of 1 to 500 characters, kept in the job's history; like every operation's
    // body, it's required (slice 3b's part 2: Studio sends it).
    const retry = operationOf("/v1/studio/indexing-jobs/{job_id}/retry", "post");
    expect((retry.requestBody as JsonObject).required).toBe(true);
    for (const op of OPERATIONS.filter((o) => o.body !== undefined)) {
      // One took none before, and an app that sends none asks for one piece (ADR-095).
      const may = op.id === "createCampaignQuote";
      expect((operationOf(op.path, op.method).requestBody as JsonObject).required, op.id).toBe(!may);
    }
    const reason = Schema.Compile(StudioIndexingRetry);
    expect(reason.Check({ reason: "Le fournisseur répond de nouveau" })).toBe(true);
    expect(reason.Check({ reason: "" })).toBe(false);
    expect(reason.Check({ reason: "x".repeat(501) })).toBe(false);
    expect(reason.Check({})).toBe(false);
    // Waiting, running, suspended, failed and stale jobs are counted apart, each count given; each job names
    // its model.
    const page = schemas["StudioIndexingJobPage"] as { required: string[] };
    expect(page.required).toEqual(expect.arrayContaining(["pending", "running", "suspended", "failed", "stale"]));
    const indexingJob = schemas["StudioIndexingJob"] as { required: string[] };
    expect(indexingJob.required).toContain("model");
    // The reindex is its own read: done of total, whether it runs or is suspended (F23's « 18 / 24 », F26).
    const reindex = SUCCESS_EXAMPLES.getStudioReindex;
    expect(Object.keys(reindex ?? {}).sort()).toEqual(["done", "none", "running", "suspended"]);
    for (const [name, example] of Object.entries(reindex ?? {})) {
      const value = example.value as { done: number; total: number };
      expect(value.done, name).toBeLessThanOrEqual(value.total);
    }
  });

  it("give Studio's usage counted by the API, the test adapter apart, so S13 adds nothing up (the examples are their rows' sums)", () => {
    const summed = [
      "requests",
      "input_tokens",
      "output_tokens",
      "audio_seconds",
      "cache_hits",
      "errors",
      "policy_rejects",
      "cost_usd_micros",
    ];
    const sum = (rows: JsonObject[], field: string) => rows.reduce((total, row) => total + (row[field] as number), 0);
    // Cache hits over a language model's calls and the hits together, rounded down; absent with neither.
    const share = (rows: JsonObject[]) => {
      const hits = sum(rows, "cache_hits");
      const calls = sum(
        rows.filter((row) => row["role"] === "language"),
        "requests",
      );
      return calls + hits === 0 ? undefined : Math.floor((hits * 10_000) / (calls + hits));
    };
    const modes = (schemas["AiMode"] as { enum: string[] }).enum;
    const roles = (schemas["AiRole"] as { enum: string[] }).enum;
    const text = (value: Json | undefined) => (typeof value === "string" ? value : "");
    // by_mode in AiMode's order, the catalog's indexing (no mode) last; by_model by role, then provider and model.
    const modeKey = (row: JsonObject) => {
      const mode = row["mode"];
      return String(typeof mode === "string" ? modes.indexOf(mode) : modes.length).padStart(2, "0");
    };
    const modelKey = (row: JsonObject) =>
      `${String(roles.indexOf(text(row["role"])))}/${text(row["provider"])}/${text(row["model"])}`;
    const inOrder = (keys: string[]) => [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const examples = Object.values(SUCCESS_EXAMPLES["getStudioAiUsage"] ?? {});
    expect(examples.length).toBeGreaterThanOrEqual(3);
    // So no check below passes for want of a case: some example has a live row of each role, the
    // indexing's (no mode), the test adapter's, and one with none at all.
    const every = examples.flatMap((example) => (example.value as JsonObject)["rows"] as JsonObject[]);
    const live = (row: JsonObject) => row["provider"] !== "fake";
    for (const role of roles)
      expect(
        every.some((row) => live(row) && row["role"] === role),
        role,
      ).toBe(true);
    expect(every.some((row) => live(row) && row["mode"] === undefined)).toBe(true);
    expect(every.some((row) => !live(row))).toBe(true);
    expect(examples.some((example) => ((example.value as JsonObject)["rows"] as JsonObject[]).length === 0)).toBe(true);
    // The cache answers a language model alone (ai §15.1).
    for (const row of every) if (row["role"] !== "language") expect(row["cache_hits"], modelKey(row)).toBe(0);
    for (const example of examples) {
      const value = example.value as JsonObject;
      const rows = value["rows"] as JsonObject[];
      const lives = rows.filter(live);
      const fake = rows.filter((row) => !live(row));
      const total = value["total"] as JsonObject;
      for (const field of summed) expect(total[field], `${example.summary} total ${field}`).toBe(sum(lives, field));
      expect(total["cache_share_basis_points"], example.summary).toBe(share(lives));
      // The test adapter's figures apart, there only when it was used.
      const adapter = value["test_adapter"] as JsonObject | undefined;
      expect(adapter === undefined, example.summary).toBe(fake.length === 0);
      for (const field of adapter === undefined ? [] : summed)
        expect(adapter?.[field], `${example.summary} test_adapter ${field}`).toBe(sum(fake, field));
      for (const [field, keyOf] of [
        ["by_mode", modeKey],
        ["by_model", modelKey],
      ] as const) {
        const items = value[field] as JsonObject[];
        expect(items.map(keyOf), `${example.summary} ${field}`).toEqual(inOrder([...new Set(lives.map(keyOf))]));
        for (const item of items) {
          const own = lives.filter((row) => keyOf(row) === keyOf(item));
          for (const each of summed) expect(item[each], `${example.summary} ${field} ${each}`).toBe(sum(own, each));
          // A share where there were a language model's calls or cache hits to count: never the
          // indexing's, an embedding or speech model's.
          expect(item["cache_share_basis_points"], `${example.summary} ${field}`).toBe(share(own));
        }
      }
      const rowKeys = rows.map((row) => `${modeKey(row)}|${modelKey(row)}`);
      expect(rowKeys, `${example.summary} rows`).toEqual(inOrder(rowKeys));
      expect(new Set(rowKeys).size, `${example.summary} rows`).toBe(rowKeys.length);
    }
    // A period is [from, to): the descriptions say so, and last month ends at this month's first instant.
    const usage = schemas["StudioAiUsage"] as { properties: Record<string, { description?: string }> };
    expect(usage.properties["from"]?.description).toMatch(/^The period's start, included\./u);
    expect(usage.properties["to"]?.description).toMatch(/^The period's end, excluded:/u);
    const last = SUCCESS_EXAMPLES["getStudioAiUsage"]?.["last_month"]?.value as JsonObject;
    expect([last["from"], last["to"]]).toEqual(["2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z"]);
  });

  it("switch the five AI workflows at the platform's own scope alone, as Mon Bro, counting nobody (ai §17; T69)", () => {
    const enumOf = (name: string) => (schemas[name] as { enum?: string[] }).enum ?? [];
    const ai = ["ai_request_guidance", "ai_merchant_guidance", "ai_price_guidance", "ai_voice", "ai_embeddings"];
    expect(enumOf("FeatureKey").filter((key) => key.startsWith("ai_"))).toEqual(ai);
    expect(enumOf("FeatureScope")[0]).toBe("platform");
    // Every example of a switch: an AI feature at the platform and nowhere else, its id `platform`,
    // named Mon Bro; a preview there counts nobody.
    const switches = ["listFeatureSwitches", "previewFeatureSwitch", "applyFeatureSwitch", "listFeatureSwitchChanges"];
    let seen = 0;
    for (const id of switches)
      for (const example of Object.values(SUCCESS_EXAMPLES[id] ?? {})) {
        const value = example.value as JsonObject;
        const items = (Array.isArray(value["items"]) ? value["items"] : [value]) as JsonObject[];
        for (const item of items) {
          const key = item["key"] as string;
          const isAi = ai.includes(key);
          expect(item["scope"] === "platform", `${id} ${key}`).toBe(isAi);
          if (!isAi) continue;
          seen += 1;
          expect([item["scope_id"], item["scope_name"], item["scope_zone"]]).toEqual([
            "platform",
            "Mon Bro",
            undefined,
          ]);
          if (item["impact"] !== undefined)
            expect(item["impact"]).toEqual({ branches: 0, buyers: 0, open_requests: 0 });
        }
      }
    expect(seen).toBeGreaterThanOrEqual(6);
  });

  it("answer the AI's refusals with their own codes: the guidance off, a session expired, no consent, a recording too long or unclear (ai §13.1; T69)", () => {
    for (const code of ["AI_UNAVAILABLE", "SESSION_EXPIRED", "VOICE_CONSENT_REQUIRED", "AI_LOCKED"] as const)
      expect(statusOf(code), code).toBe(409);
    // AI_LOCKED on S14's switches alone, as PAID_JOINS_LOCKED (FQ59).
    expect(
      OPERATIONS.filter((op) => errorsOf(op).includes("AI_LOCKED"))
        .map((op) => op.id)
        .sort(),
    ).toEqual(["applyFeatureSwitch", "previewFeatureSwitch"]);
    for (const code of ["AUDIO_TOO_LONG", "AUDIO_UNCLEAR"] as const) expect(statusOf(code), code).toBe(422);
    // AI_UNAVAILABLE where a model would answer: at a session's start, a message, a recording, a
    // transcription; never on a tap, which calls none (ai §4.2), nor on Studio's reads.
    const unavailable = OPERATIONS.filter((op) => errorsOf(op).includes("AI_UNAVAILABLE")).map((op) => op.id);
    for (const id of unavailable) expect(id, id).toMatch(/^(?:create|send|transcribe)/u);
    for (const op of AI_OPERATIONS.filter((candidate) => /^answer/u.test(candidate.id)))
      expect(errorsOf(op), op.id).not.toContain("AI_UNAVAILABLE");
  });
});
