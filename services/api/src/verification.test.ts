// What a verification still needs (VERIFICATION_INCOMPLETE's `missing`; spec §18; F23; FQ39;
// docs/plans/stage-1-verification.md section 1): each item alone, then together in the contract's
// order, and a submission's documents' own shape.
import { describe, expect, it } from "vitest";
import { documentsFault, inItemOrder, missingFor, type Readiness } from "./verification.ts";

const complete: Readiness = {
  categories: 2,
  branches: [{ zoneOpen: true, periods: 3, photos: 1 }],
  askedDocuments: [],
  sentDocuments: [],
};

describe("what a submission still needs", () => {
  it("needs nothing when complete, with no document on a first submission (FQ39)", () => {
    expect(missingFor(complete)).toEqual([]);
  });

  it("names each item alone", () => {
    const alone: [string, Readiness][] = [
      ["categories", { ...complete, categories: 0 }],
      ["branch_zone", { ...complete, branches: [{ zoneOpen: false, periods: 3, photos: 1 }] }],
      ["branch_hours", { ...complete, branches: [{ zoneOpen: true, periods: 0, photos: 1 }] }],
      ["branch_photo", { ...complete, branches: [{ zoneOpen: true, periods: 3, photos: 0 }] }],
      ["identity_document", { ...complete, askedDocuments: ["identity_document"] }],
      ["branch_document", { ...complete, askedDocuments: ["branch_document"], sentDocuments: [] }],
    ];
    for (const [item, readiness] of alone) expect([item, missingFor(readiness)]).toEqual([item, [item]]);
  });

  it("names an item once however many branches miss it, all of them in the contract's order", () => {
    expect(
      missingFor({
        categories: 0,
        branches: [
          { zoneOpen: true, periods: 0, photos: 0 },
          { zoneOpen: false, periods: 0, photos: 0 },
        ],
        askedDocuments: ["branch_document", "identity_document"],
        sentDocuments: ["identity_document"],
      }),
    ).toEqual(["categories", "branch_zone", "branch_hours", "branch_photo", "branch_document"]);
    expect(inItemOrder(["branch_document", "business_name", "branch_document"])).toEqual([
      "business_name",
      "branch_document",
    ]);
  });

  it("takes a document of each kind asked for, and only asks with a resubmission", () => {
    expect(
      missingFor({
        ...complete,
        askedDocuments: ["identity_document", "branch_document"],
        sentDocuments: ["branch_document", "identity_document"],
      }),
    ).toEqual([]);
  });
});

describe("a submission's documents' own shape", () => {
  it("refuses an upload twice, and a branch named for the wrong kind or not for a branch document", () => {
    const id = { upload_id: "upl_a", kind: "identity_document" } as const;
    expect(documentsFault([])).toBe(false);
    expect(documentsFault([id])).toBe(false);
    expect(documentsFault([id, id])).toBe(true);
    expect(documentsFault([{ ...id, branch_id: "brn_a" }])).toBe(true);
    expect(documentsFault([{ upload_id: "upl_b", kind: "branch_document" }])).toBe(true);
    expect(documentsFault([{ upload_id: "upl_b", kind: "branch_document", branch_id: "brn_a" }])).toBe(false);
  });
});
