// The decisions on a shop's proposal and a buyer's suggestion (src/submission-decision.ts): which each
// takes, which waits for one, and the body the contract takes for each, or what its form still lacks
// (decideCatalogSubmission, decideCatalogSuggestion; FQ33, FQ54, FQ55, FQ79; ux §19's reason for
// every decision).
import { describe, expect, it } from "vitest";

import {
  blankDraft,
  chooses,
  OUTCOMES,
  submissionBody,
  waitsForStudio,
  type Draft,
  type Outcome,
} from "./submission-decision.ts";
import { SUBMISSION_STATUSES } from "./submissions.ts";

const VARIANT = "var_telesahel_43ts";
const FAMILY = "prd_smart_tv_43";
const draft = (outcome: Outcome, fields: Partial<Draft> = {}): Draft => ({ ...blankDraft(outcome), ...fields });

describe("the decisions a submission takes", () => {
  it("are the contract's own for each source, those that name an entry of the catalog apart", () => {
    expect([...OUTCOMES.shop].sort()).toEqual(["approve", "match", "reject", "request_information"]);
    expect([...OUTCOMES.buyer].sort()).toEqual(["reject", "request_information", "resolve"]);
    expect([...new Set([...OUTCOMES.shop, ...OUTCOMES.buyer])].filter(chooses).sort()).toEqual([
      "approve",
      "match",
      "resolve",
    ]);
  });

  it("are taken only while it waits for Studio (any other state answers STATE_CONFLICT)", () => {
    expect(SUBMISSION_STATUSES.filter(waitsForStudio)).toEqual(["submitted"]);
  });
});

describe("a decision that names an entry", () => {
  it("approves or matches with the variant, whether Studio found it as described (FQ79), and a note", () => {
    for (const outcome of ["approve", "match"] as const) {
      expect(
        submissionBody(draft(outcome, { entry: VARIANT, asDescribed: true, reason: "  Identité vérifiée.  " })),
      ).toEqual({ body: { outcome, entry_id: VARIANT, as_described: true, reason: "Identité vérifiée." } });
      expect(submissionBody(draft(outcome, { entry: VARIANT, reason: "Taille différente." }))).toEqual({
        body: { outcome, entry_id: VARIANT, as_described: false, reason: "Taille différente." },
      });
    }
  });

  it("resolves a buyer's suggestion to a published family or variant, with nothing said of it as described", () => {
    expect(submissionBody(draft("resolve", { entry: FAMILY, asDescribed: true, reason: "Même téléviseur." }))).toEqual({
      body: { outcome: "resolve", entry_id: FAMILY, reason: "Même téléviseur." },
    });
  });

  it("lacks its entry, or its note, or both, each named", () => {
    for (const outcome of ["approve", "match", "resolve"] as const) {
      expect(submissionBody(draft(outcome))).toEqual({ missing: ["entry", "reason"] });
      expect(submissionBody(draft(outcome, { reason: "Même produit" }))).toEqual({ missing: ["entry"] });
      expect(submissionBody(draft(outcome, { entry: "../x", reason: "Même produit" }))).toEqual({ missing: ["entry"] });
      expect(submissionBody(draft(outcome, { entry: VARIANT, reason: "  " }))).toEqual({ missing: ["reason"] });
      expect(submissionBody(draft(outcome, { entry: VARIANT, reason: "x".repeat(501) }))).toEqual({
        missing: ["reason"],
      });
    }
  });
});

describe("a request for information", () => {
  it("carries the message its submitter reads, Studio's own note only when one was written", () => {
    expect(
      submissionBody(
        draft("request_information", { message: "  Le Wi-Fi est-il intégré ?  ", reason: " Vérifier la fiche. " }),
      ),
    ).toEqual({
      body: { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?", reason: "Vérifier la fiche." },
    });
    expect(submissionBody(draft("request_information", { message: "Lequel ?", reason: "  " }))).toEqual({
      body: { outcome: "request_information", message: "Lequel ?" },
    });
  });

  it("lacks its message; a note is lacking only when it's too long", () => {
    expect(submissionBody(draft("request_information", { reason: "Vérifier" }))).toEqual({ missing: ["message"] });
    expect(submissionBody(draft("request_information", { message: "x".repeat(501) }))).toEqual({
      missing: ["message"],
    });
    expect(submissionBody(draft("request_information", { message: "Lequel ?", reason: "x".repeat(501) }))).toEqual({
      missing: ["reason"],
    });
  });
});

describe("a rejection", () => {
  it("carries the reason its submitter reads, trimmed, at most the contract's 500 characters", () => {
    expect(submissionBody(draft("reject", { reason: " Ajouter une photo de l’étiquette. " }))).toEqual({
      body: { outcome: "reject", reason: "Ajouter une photo de l’étiquette." },
    });
    expect(submissionBody(draft("reject", { reason: "x".repeat(500) }))).toMatchObject({ body: { outcome: "reject" } });
    for (const reason of ["", "   ", "x".repeat(501)]) {
      expect(submissionBody(draft("reject", { reason }))).toEqual({ missing: ["reason"] });
    }
  });
});

it("sends nothing a decision doesn't take", () => {
  const everything = { entry: VARIANT, asDescribed: true, message: "Lequel ?", reason: "Non" };
  expect(submissionBody(draft("reject", everything))).toEqual({ body: { outcome: "reject", reason: "Non" } });
  expect(submissionBody(draft("request_information", everything))).toEqual({
    body: { outcome: "request_information", message: "Lequel ?", reason: "Non" },
  });
  expect(submissionBody(draft("match", everything))).toEqual({
    body: { outcome: "match", entry_id: VARIANT, as_described: true, reason: "Non" },
  });
});
