// S04's reported reviews (src/review-reports.ts): the fields the queue and a report pick from the
// contract's answers and nothing more (T9; FQ44: never a buyer's name, a purchase or a price), the
// filters an address carries, the words, and the decision's body. The answers are the contract's own
// examples (packages/contracts src/fixtures/support.ts), so a change there shows here.
import { describe, expect, it } from "vitest";

import { REASON_MAX } from "./command.ts";
import { contractExample as example } from "./contract-examples.ts";
import {
  apiQuery,
  cursorIn,
  decisionBody,
  excerpt,
  fileQuery,
  filterOf,
  monthWords,
  outcomeWords,
  pickReport,
  pickReportPage,
  ratingWords,
  reasonWords,
  reportIdOf,
  reviewQueueHref,
  reviewReportHref,
  type ReviewReport,
} from "./review-reports.ts";

const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";

const open = (): Record<string, unknown> => ({ ...(example("getStudioReviewReport", "open") as object) });
const kept = (): Record<string, unknown> => ({ ...(example("getStudioReviewReport", "kept") as object) });
const picked = (value: unknown): ReviewReport => {
  const report = pickReport(value);
  if (report === null) throw new Error("the example should be read");
  return report;
};

describe("a reported review", () => {
  it("reads the contract's open report: the branch, the five ratings, the month, the response, the report", () => {
    expect(picked(open())).toEqual({
      id: "rpt_rev_awa_b",
      state: "open",
      reviewId: "rev_awa_b",
      branch: { id: expect.any(String) as string, name: "Maison Awa · Gounghin" },
      ratings: { price_compliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 },
      text: "Produit conforme, retrait bien organisé.",
      month: "2026-11",
      response: "Merci pour votre retour.",
      hidden: false,
      reason: "other",
      note: "Contenu contesté par la boutique.",
      receivedAt: open()["received_at"],
      decision: null,
    });
  });

  it("reads a decided report's decision: the outcome, its reason, who and when", () => {
    const report = picked(kept());
    expect(report.state).toBe("decided");
    // The contract's operator has no display name: no one by name.
    expect(report.decision).toEqual({
      outcome: "kept",
      reason: "L’avis décrit une expérience d’achat sans contenu interdit.",
      by: null,
      decidedAt: expect.any(String) as string,
    });
    const decision = {
      ...(kept()["decision"] as Record<string, unknown>),
      by: { user_id: "usr_founder", display_name: "Ben" },
    };
    expect(picked({ ...kept(), decision }).decision?.by).toBe("Ben");
    // A name left blank names no one, as the contract's empty string allows.
    const blank = { ...decision, by: { user_id: "usr_founder", display_name: " " } };
    expect(picked({ ...kept(), decision: blank }).decision?.by).toBeNull();
  });

  it("keeps none of a field the contract adds later (T9)", () => {
    const report = picked({ ...open(), buyer_name: SENTINEL, purchase_id: SENTINEL, total_xof: 160_000 });
    expect(JSON.stringify(report)).not.toContain(SENTINEL);
    expect(JSON.stringify(report)).not.toContain("160000");
    const branch = { ...(open()["branch"] as Record<string, unknown>), phone: SENTINEL };
    expect(JSON.stringify(picked({ ...open(), branch }))).not.toContain(SENTINEL);
  });

  it("refuses an answer whose fields it doesn't know", () => {
    const refused = [
      { ...open(), id: "rpt rev" },
      { ...open(), state: "closed" },
      { ...open(), reason: "rude" },
      { ...open(), accuracy: 6 },
      { ...open(), service: 0 },
      { ...open(), collection: 4.5 },
      { ...open(), availability: undefined },
      { ...open(), purchase_month: "2026-11-20" },
      { ...open(), purchase_month: "2026-13" },
      { ...open(), hidden: "no" },
      { ...open(), received_at: "2 décembre" },
      { ...open(), text: "   " },
      { ...open(), note: 12 },
      { ...open(), branch: { id: "br", name: "Maison Awa" } },
      // A decided report names its decision; an open one has none.
      { ...open(), state: "decided" },
      { ...kept(), state: "open" },
      { ...kept(), decision: { ...(kept()["decision"] as Record<string, unknown>), outcome: "deleted" } },
      { ...kept(), decision: { ...(kept()["decision"] as Record<string, unknown>), reason: "" } },
    ];
    for (const value of refused) expect(pickReport(value)).toBeNull();
  });

  it("reads a report with no text, response or note", () => {
    const bare = open();
    delete bare["text"];
    delete bare["response"];
    delete bare["note"];
    expect(picked(bare)).toMatchObject({ text: null, response: null, note: null });
  });

  it("shortens a branch name past 100 characters, however long the contract lets it be", () => {
    const branch = { ...(open()["branch"] as Record<string, unknown>), name: "M".repeat(150) };
    expect(picked({ ...open(), branch }).branch.name).toBe(`${"M".repeat(99)}… · Gounghin`);
    const longer = { ...branch, name: "M".repeat(800) };
    expect(picked({ ...open(), branch: longer }).branch.name).toBe(`${"M".repeat(99)}… · Gounghin`);
  });
});

describe("the queue", () => {
  it("reads the contract's page, and refuses a page with a report it doesn't read", () => {
    const page = pickReportPage(example("listStudioReviewReports", "one"));
    expect(page?.items.map((item) => item.id)).toEqual(["rpt_rev_awa_b"]);
    expect(page?.next).toBeNull();
    expect(page?.serverTime).toBe("2026-12-02T10:00:00Z");
    expect(pickReportPage(example("listStudioReviewReports", "empty"))?.items).toEqual([]);
    expect(pickReportPage({ items: [{ ...open(), reason: "rude" }], server_time: "2026-12-02T10:00:00Z" })).toBeNull();
    expect(pickReportPage({ items: [], next_cursor: "", server_time: "2026-12-02T10:00:00Z" })).toBeNull();
    expect(pickReportPage({ items: [] })).toBeNull();
  });

  it("opens on the reports to examine, and keeps the filters an address carries", () => {
    expect(filterOf({})).toEqual({ state: "open", branch: null });
    expect(filterOf({ etat: "decided" })).toEqual({ state: "decided", branch: null });
    expect(filterOf({ etat: "tous", boutique: "br_maison_awa_gounghin" })).toEqual({
      state: "all",
      branch: "br_maison_awa_gounghin",
    });
    expect(filterOf({ etat: "closed", boutique: "br maison" })).toEqual({ state: "open", branch: null });
    expect(filterOf({ etat: ["decided", "tous"] })).toEqual({ state: "open", branch: null });
  });

  it("writes the filters back to the address, and to the contract's query", () => {
    expect(fileQuery({ state: "open", branch: null }).toString()).toBe("");
    expect(fileQuery({ state: "all", branch: "br_a" }).toString()).toBe("etat=tous&boutique=br_a");
    expect(fileQuery({ state: "decided", branch: null }).toString()).toBe("etat=decided");
    expect(apiQuery({ state: "open", branch: null }, null).toString()).toBe("state=open");
    expect(apiQuery({ state: "all", branch: "br_a" }, "page-2").toString()).toBe("branch_id=br_a&cursor=page-2");
    expect(apiQuery({ state: "decided", branch: null }, null).toString()).toBe("state=decided");
  });

  it("goes with a report's address, the page too, and reads only a cursor the contract could give", () => {
    expect(reviewQueueHref({ state: "open", branch: null })).toBe("/assistance/signalements/avis");
    expect(reviewQueueHref({ state: "all", branch: "br_a" }, "page-2")).toBe(
      "/assistance/signalements/avis?etat=tous&boutique=br_a&curseur=page-2",
    );
    expect(reviewReportHref("rpt_1", { state: "decided", branch: null }, "page-2")).toBe(
      "/assistance/signalements/avis/rpt_1?etat=decided&curseur=page-2",
    );
    expect(reviewReportHref("rpt/1", { state: "open", branch: null }, null)).toBe(
      "/assistance/signalements/avis/rpt%2F1",
    );
    expect(cursorIn({ curseur: "page-2" })).toBe("page-2");
    for (const curseur of ["", "x".repeat(513), ["a", "b"], undefined]) expect(cursorIn({ curseur })).toBeNull();
  });

  it("takes a report's id as the contract writes them", () => {
    expect(reportIdOf("rpt_rev_awa_b")).toBe("rpt_rev_awa_b");
    expect(reportIdOf("../rpt")).toBeNull();
    expect(reportIdOf("")).toBeNull();
  });
});

describe("the words", () => {
  it("writes the month, never a day (FQ44)", () => {
    expect(monthWords("2026-11")).toBe("novembre 2026");
    expect(monthWords("2027-08")).toBe("août 2027");
    expect(monthWords("2027-01")).toBe("janvier 2027");
  });

  it("names the ratings as the shop's public page does", () => {
    expect(ratingWords("price_compliance")).toBe("Respect du prix");
    expect(ratingWords("accuracy")).toBe("Conformité du produit");
    expect(ratingWords("collection")).toBe("Retrait");
  });

  it("keeps a branch's note to one line of the queue", () => {
    expect(excerpt("Contenu contesté par la boutique.")).toBe("Contenu contesté par la boutique.");
    expect(excerpt("  Deux\nlignes  ")).toBe("Deux lignes");
    expect(excerpt("é".repeat(130))).toBe(`${"é".repeat(119)}…`);
  });

  it("names each reason and each outcome", () => {
    expect(reasonWords("other")).toBe("Autre motif");
    expect(reasonWords("contact_details")).toBe("Coordonnées personnelles");
    expect(outcomeWords("kept")).toBe("Avis conservé");
    expect(outcomeWords("hidden")).toBe("Avis masqué");
  });
});

describe("the decision's body", () => {
  it("sends the outcome and the reason, trimmed", () => {
    expect(decisionBody({ outcome: "hidden", reason: "  Coordonnées dans l’avis.  " })).toEqual({
      body: { outcome: "hidden", reason: "Coordonnées dans l’avis." },
    });
  });

  it("names what it lacks, and refuses a reason too long rather than cut it", () => {
    expect(decisionBody({ outcome: null, reason: "" })).toEqual({ missing: ["outcome", "reason"] });
    expect(decisionBody({ outcome: "kept", reason: "   " })).toEqual({ missing: ["reason"] });
    expect(decisionBody({ outcome: null, reason: "Motif." })).toEqual({ missing: ["outcome"] });
    expect(decisionBody({ outcome: "kept", reason: "x".repeat(REASON_MAX + 1) })).toEqual({ missing: ["reason"] });
    expect(decisionBody({ outcome: "kept", reason: "x".repeat(REASON_MAX) })).toEqual({
      body: { outcome: "kept", reason: "x".repeat(REASON_MAX) },
    });
  });
});
