// What Studio keeps of an operator (src/operators.ts; T9): the name alone, under each field of the
// contract that holds one, so call() (src/api.ts) hands no page an operator's account id. The contract
// is read twice: its schemas, so a field that comes to hold an operator under a new name, or an
// operator in an array or a union, fails here; and its examples, so no answer of an operation Studio
// calls keeps an operator's id.
import { OPERATIONS } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { pickCasePage } from "./cases.ts";
import { contractExample as example, contractExamples } from "./contract-examples.ts";
import { OPERATOR_FIELDS, ownDecision, withoutOperatorIds } from "./operators.ts";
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

  it("says that one person proposed and decided a change, without saying who (FQ127)", () => {
    const by = { user_id: "usr_a", display_name: "Ben" };
    const other = { user_id: "usr_b", display_name: "Ben" };
    const own = withoutOperatorIds({ corrections: [{ by, decided_by: by }] });
    expect(own).toEqual({
      corrections: [{ by: { display_name: "Ben" }, decided_by: { display_name: "Ben", proposer: true } }],
    });
    expect(ownDecision({ display_name: "Ben", proposer: true })).toBe(true);
    // One name isn't one person, and two the API doesn't name aren't known to be.
    for (const [one, two] of [
      [by, other],
      [{}, {}],
      [by, undefined],
      ["studio", "studio"],
    ]) {
      const { decided_by: decidedBy } = withoutOperatorIds({ by: one, decided_by: two }) as { decided_by: unknown };
      expect(ownDecision(decidedBy)).toBe(false);
    }
  });

  it("keeps nothing but a name that is text, whatever else the field holds", () => {
    expect(withoutOperatorIds({ by: { display_name: "Awa", phone: "+22670000000" } })).toEqual({
      by: { display_name: "Awa" },
    });
    expect(withoutOperatorIds({ by: { user_id: "usr_a", display_name: 5 } })).toEqual({ by: {} });
    expect(withoutOperatorIds({ by: [{ user_id: "usr_a" }, { user_id: "usr_b", display_name: "Ben" }] })).toEqual({
      by: [{}, { display_name: "Ben" }],
    });
  });

  it("finds it in arrays and nested objects, and keeps every other field as it is", () => {
    const answer = {
      id: "ent_1",
      published: { number: 2, saved_by: { user_id: "usr_a" }, published_by: { user_id: "usr_b", display_name: "Awa" } },
      events: [
        { at: "2026-12-02T08:40:00Z", by: { user_id: "usr_c", display_name: "Ben" } },
        { at: "2026-12-02T08:41:00Z", by: "merchant" },
      ],
      count: 3,
      tags: ["a", null],
    };
    expect(withoutOperatorIds(answer)).toEqual({
      id: "ent_1",
      published: { number: 2, saved_by: {}, published_by: { display_name: "Awa" } },
      events: [
        { at: "2026-12-02T08:40:00Z", by: { display_name: "Ben" } },
        { at: "2026-12-02T08:41:00Z", by: "merchant" },
      ],
      count: 3,
      tags: ["a", null],
    });
  });

  it("keeps a field of the same name that isn't an object, and an id outside those fields", () => {
    // S03's VerificationEvent says who acted by a word.
    expect(withoutOperatorIds({ by: "studio", assignee: null })).toEqual({ by: "studio", assignee: null });
    // S14 / Droits: the operators' own rows, which the page sends none of on (app/(studio)/reglages/equipe).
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
function isOperatorSchema(schema: unknown): boolean {
  if (typeof schema !== "object" || schema === null) return false;
  const properties = (schema as Record<string, unknown>)["properties"];
  return (
    typeof properties === "object" &&
    properties !== null &&
    Object.keys(properties).sort().join(",") === "display_name,user_id"
  );
}

/** Where a schema holds an operator: the names of the fields whose value is one (`fields`), and the
 * paths where one sits anywhere else, in an array or a union (`elsewhere`). */
interface Holders {
  readonly fields: Set<string>;
  readonly elsewhere: string[];
}

function operatorHolders(schema: unknown, path: string, found: Holders, seen = new Set<unknown>()): Holders {
  if (typeof schema !== "object" || schema === null) return found;
  if (isOperatorSchema(schema)) {
    found.elsewhere.push(path);
    return found;
  }
  if (seen.has(schema)) return found;
  seen.add(schema);
  const record = schema as Record<string, unknown>;
  const properties = record["properties"];
  if (typeof properties === "object" && properties !== null) {
    for (const [name, property] of Object.entries(properties)) {
      if (isOperatorSchema(property)) found.fields.add(name);
      else operatorHolders(property, `${path}.${name}`, found, seen);
    }
  }
  for (const key of ["items", "anyOf", "allOf", "oneOf", "not", "additionalProperties"]) {
    const value = record[key];
    for (const part of Array.isArray(value) ? value : [value]) operatorHolders(part, `${path}[${key}]`, found, seen);
  }
  return found;
}

const studioOperations = Object.keys(OPERATION_ROLES);

describe("the contract's answers to Studio", () => {
  it("hold operators only under the fields call() takes down to a name, each the field's whole value", () => {
    // Every operation's answer, not only those Studio calls today.
    const found: Holders = { fields: new Set(), elsewhere: [] };
    for (const op of OPERATIONS) if (op.ok.status !== 204) operatorHolders(op.ok.json, op.id, found);
    expect([...found.fields].sort()).toEqual([...OPERATOR_FIELDS].sort());
    expect(found.elsewhere).toEqual([]);
  });

  it("are read by a walk that sees an operator in an array or a union, so the check above can fail", () => {
    const operator = { type: "object", properties: { user_id: {}, display_name: {} } };
    const schema = {
      properties: { by: operator, crew: { type: "array", items: operator }, either: { anyOf: [operator, {}] } },
    };
    const found = operatorHolders(schema, "x", { fields: new Set(), elsewhere: [] });
    expect([...found.fields]).toEqual(["by"]);
    expect(found.elsewhere).toEqual(["x.crew[items]", "x.either[anyOf]"]);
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
