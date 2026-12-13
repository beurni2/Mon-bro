// What Studio keeps of an operator (src/operators.ts; T9): the name alone, under each field of the
// contract that holds one, so call() (src/api.ts) hands no page an operator's account id. The contract
// is read twice: its schemas, so a field that comes to hold an operator under a new name fails here,
// and its examples, so no answer of an operation Studio calls keeps an operator's id.
import { OPERATIONS } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { pickCasePage } from "./cases.ts";
import { contractExample as example, contractExamples } from "./contract-examples.ts";
import { OPERATOR_FIELDS, withoutOperatorIds } from "./operators.ts";
import { pickPhoto, pickPhotoPage } from "./photos.ts";
import { pickReportPage } from "./review-reports.ts";
import { OPERATION_ROLES } from "./roles.ts";
import { pickAccount, pickAction } from "./support.ts";

describe("an operator in an answer", () => {
  it("keeps its name and nothing else, under each field that holds one", () => {
    for (const field of OPERATOR_FIELDS) {
      expect(withoutOperatorIds({ [field]: { user_id: "usr_founder", display_name: "Ben", phone: "+226" } })).toEqual({
        [field]: { display_name: "Ben" },
      });
      expect(withoutOperatorIds({ [field]: { user_id: "usr_founder" } })).toEqual({ [field]: {} });
    }
  });

  it("finds it in arrays and nested objects, and keeps every other field as it is", () => {
    const answer = {
      id: "ent_1",
      published: { number: 2, saved_by: { user_id: "usr_a" }, published_by: { user_id: "usr_b", display_name: "Awa" } },
      events: [
        { at: "2026-12-02T08:40:00Z", by: { user_id: "usr_c", display_name: "Ben" } },
        { at: "2026-12-02T08:41:00Z", by: "buyer" },
      ],
      count: 3,
      tags: ["a", null],
    };
    expect(withoutOperatorIds(answer)).toEqual({
      id: "ent_1",
      published: { number: 2, saved_by: {}, published_by: { display_name: "Awa" } },
      events: [
        { at: "2026-12-02T08:40:00Z", by: { display_name: "Ben" } },
        { at: "2026-12-02T08:41:00Z", by: "buyer" },
      ],
      count: 3,
      tags: ["a", null],
    });
  });

  it("keeps a field of the same name that isn't an operator, and an id outside those fields", () => {
    expect(withoutOperatorIds({ by: "studio", assignee: null })).toEqual({ by: "studio", assignee: null });
    // S14 / Droits: the operators' own rows, which the page names by name (app/(studio)/parametres/droits).
    const staff = { items: [{ user_id: "usr_debby", display_name: "Debby" }] };
    expect(withoutOperatorIds(staff)).toEqual(staff);
    for (const value of [null, 3, "texte", true, undefined]) expect(withoutOperatorIds(value)).toBe(value);
  });

  it("keeps a `__proto__` field an answer holds as a plain field", () => {
    const kept = withoutOperatorIds(JSON.parse('{"__proto__": {"by": {"user_id": "usr_a"}}}')) as object;
    expect(Object.getPrototypeOf(kept)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(kept, "__proto__")?.value).toEqual({ by: {} });
  });
});

/** Whether a schema is the contract's Operator (as is, or optional): its two fields, the account's id. */
function isOperatorSchema(schema: Record<string, unknown>): boolean {
  const properties = schema["properties"];
  return (
    typeof properties === "object" &&
    properties !== null &&
    Object.keys(properties).sort().join(",") === "display_name,user_id"
  );
}

/** The names of the fields that hold an operator anywhere in a schema. */
function operatorFields(schema: unknown, found = new Set<string>(), seen = new Set<unknown>()): Set<string> {
  if (typeof schema !== "object" || schema === null || seen.has(schema)) return found;
  seen.add(schema);
  const record = schema as Record<string, unknown>;
  const properties = record["properties"];
  if (typeof properties === "object" && properties !== null) {
    for (const [name, property] of Object.entries(properties)) {
      if (isOperatorSchema(property as Record<string, unknown>)) found.add(name);
      operatorFields(property, found, seen);
    }
  }
  for (const key of ["items", "anyOf", "allOf", "oneOf", "not", "additionalProperties"]) {
    const value = record[key];
    for (const part of Array.isArray(value) ? value : [value]) operatorFields(part, found, seen);
  }
  return found;
}

const studioOperations = Object.keys(OPERATION_ROLES);

describe("the contract's answers to Studio", () => {
  it("hold operators only under the fields call() takes down to a name", () => {
    const fields = new Set<string>();
    for (const operation of studioOperations) {
      const op = OPERATIONS.find((o) => o.id === operation);
      if (op === undefined) throw new Error(`${operation} is not in the contract`);
      if (op.ok.status !== 204) operatorFields(op.ok.json, fields);
    }
    expect(fields.size).toBeGreaterThan(0);
    for (const field of fields) expect(OPERATOR_FIELDS).toContain(field);
  });

  it("keep no operator's account id once call() has read them", () => {
    let examples = 0;
    for (const operation of studioOperations) {
      if (operation === "listStudioStaff") continue; // the operators' own rows: S14 / Droits names them by name
      for (const [name, value] of Object.entries(contractExamples(operation))) {
        examples += 1;
        expect(JSON.stringify(withoutOperatorIds(value)), `${operation} ${name}`).not.toContain('"user_id"');
      }
    }
    expect(examples).toBeGreaterThan(50);
  });

  it("read as before in the pages that pick an operator's name", () => {
    const same = (pick: (value: unknown) => unknown, value: Record<string, unknown>) => {
      expect(pick(value)).not.toBeNull();
      expect(pick(withoutOperatorIds(value))).toEqual(pick(value));
    };
    const storage = "https://storage.monbro.test";
    same((value) => pickPhoto(value, storage), example("getStudioCatalogImage", "approved"));
    same((value) => pickPhotoPage(value, storage), example("listStudioCatalogImages", "all"));
    same(pickCasePage, example("listStudioSupportCases", "queue"));
    same(pickReportPage, example("listStudioReviewReports", "one"));
    same(pickAccount, example("openStudioAccount", "opened"));
    same(pickAction, example("revokeStudioAccountSessions", "revoked"));
    same(pickAction, example("recordStudioAccountRequest", "recovery"));
  });
});
