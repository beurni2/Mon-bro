// S04's reports of what a shop says of a product (src/details-reports.ts; ADR-092): the fields the queue and a report
// pick from the contract's answers and nothing more (T9: never who reported), where these details stand now, the
// addresses, and the words. The answers are the contract's own examples (packages/contracts src/fixtures/support.ts),
// so a change there shows here.
import { describe, expect, it } from "vitest";

import { contractExample as example } from "./contract-examples.ts";
import {
  detailsOutcomeWords,
  detailsQueueHref,
  detailsReportHref,
  lengthWords,
  pickDetailsReport,
  pickDetailsReportPage,
  saidInShort,
  standingWords,
  subjectWords,
  type DetailsReport,
  type Standing,
} from "./details-reports.ts";

const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";

const page = (): Record<string, unknown> => ({ ...(example("listStudioDetailsReports", "one") as object) });
const open = (): Record<string, unknown> => ({
  ...((page()["items"] as readonly Record<string, unknown>[])[0] as object),
});
const hidden = (): Record<string, unknown> => ({ ...(example("decideStudioDetailsReport", "hidden") as object) });
const without = (from: Record<string, unknown>, ...fields: readonly string[]) =>
  Object.fromEntries(Object.entries(from).filter(([field]) => !fields.includes(field)));
const picked = (value: unknown): DetailsReport => {
  const report = pickDetailsReport(value);
  if (report === null) throw new Error("the example should be read");
  return report;
};

describe("a report of a shop's own details", () => {
  it("reads the contract's open report: the product, the branch, what the shop wrote and recorded, the report", () => {
    expect(picked(open())).toEqual({
      id: "rpt_details_wend_riz",
      state: "open",
      branch: { id: expect.any(String) as string, name: "Alimentation Wend · Pissy" },
      product: "Riz parfumé Marque du Marché · 25 kg",
      written: open()["shop_note"],
      voice: 14,
      savedAt: open()["saved_at"],
      standing: "shown",
      reason: "contact_details",
      note: open()["note"],
      receivedAt: open()["received_at"],
      decision: null,
    });
  });

  it("reads what a shop says of itself, which names no product", () => {
    expect(picked(without(open(), "variant"))).toEqual({ ...picked(open()), product: null });
  });

  it("reads a decided report's decision: the outcome, its reason, who and when", () => {
    const report = picked(hidden());
    expect(report.state).toBe("decided");
    expect(report.decision).toMatchObject({ outcome: "hidden", reason: expect.any(String) as string });
  });

  it("reads words alone, or a recording alone, and refuses details that say nothing", () => {
    expect(picked(without(open(), "voice"))).toMatchObject({ voice: null });
    expect(picked(without(open(), "shop_note"))).toMatchObject({ written: null, voice: 14 });
    expect(pickDetailsReport(without(open(), "shop_note", "voice"))).toBeNull();
  });

  it("says where they stand now: on the product, no longer, or hidden, which comes before the rest", () => {
    const standing = (shown: boolean, off: boolean) => picked({ ...open(), shown, hidden: off }).standing;
    expect(standing(true, false)).toBe("shown");
    expect(standing(false, false)).toBe("replaced");
    expect(standing(false, true)).toBe("hidden");
    expect(standing(true, true)).toBe("hidden");
  });

  it("keeps the details' and the product's ids, and any field the contract adds, on Studio's server (T9)", () => {
    const report = picked({ ...open(), reporter: SENTINEL, phone: SENTINEL, url: SENTINEL });
    const shown = JSON.stringify(report);
    expect(shown).not.toContain(SENTINEL);
    expect(shown).not.toContain(String(open()["details_id"]));
    expect(shown).not.toContain(String((open()["variant"] as Record<string, unknown>)["id"]));
    for (const field of ["branch", "variant", "voice"]) {
      const planted = { ...open(), [field]: { ...(open()[field] as object), url: SENTINEL } };
      expect(JSON.stringify(picked(planted))).not.toContain(SENTINEL);
    }
  });

  it("refuses a report Studio wouldn't read", () => {
    for (const broken of [
      null,
      { ...open(), id: "../x" },
      { ...open(), reason: "rude" },
      { ...open(), state: "closed" },
      { ...open(), variant: { id: "var_x" } },
      { ...open(), variant: null },
      { ...open(), shop_note: "" },
      { ...open(), shop_note: 12 },
      { ...open(), voice: { seconds: 0 } },
      { ...open(), voice: { seconds: 31 } },
      { ...open(), voice: { seconds: "14" } },
      { ...open(), saved_at: "yesterday" },
      { ...open(), shown: "yes" },
      without(open(), "hidden"),
      { ...open(), note: "" },
      { ...open(), state: "decided" },
      { ...hidden(), state: "open" },
    ]) {
      expect(pickDetailsReport(broken)).toBeNull();
    }
  });

  it("reads the queue's page with its cursor and time, and refuses one with a report it can't read", () => {
    expect(pickDetailsReportPage(page())).toMatchObject({ next: null, serverTime: "2026-12-02T10:00:00Z" });
    expect(pickDetailsReportPage({ ...page(), next_cursor: "page-2" })?.next).toBe("page-2");
    expect(pickDetailsReportPage({ ...page(), next_cursor: "" })).toBeNull();
    expect(pickDetailsReportPage({ ...page(), items: [{ ...open(), voice: "14 s" }] })).toBeNull();
    expect(pickDetailsReportPage(example("listStudioDetailsReports", "empty"))?.items).toEqual([]);
  });
});

describe("the addresses", () => {
  it("keep the queue's choice and page, on a report too", () => {
    expect(detailsQueueHref("open")).toBe("/assistance/signalements/details");
    expect(detailsQueueHref("all", "page-2")).toBe("/assistance/signalements/details?etat=tous&curseur=page-2");
    expect(detailsReportHref("rpt_1", "decided", null)).toBe("/assistance/signalements/details/rpt_1?etat=decided");
    expect(detailsReportHref("rpt/1", "open", null)).toBe("/assistance/signalements/details/rpt%2F1");
  });
});

describe("the words", () => {
  it("say a line of what the shop said: its words cut to one, its recording by its length", () => {
    expect(lengthWords(14)).toBe("14\u00a0s");
    expect(saidInShort({ written: "Sac  bien\nfermé.", voice: null })).toEqual({
      words: "Sac bien fermé.",
      voice: null,
    });
    expect(saidInShort({ written: null, voice: 14 })).toEqual({
      words: null,
      voice: "Enregistrement de 14\u00a0s",
    });
    expect(saidInShort({ written: "é".repeat(200), voice: 30 }).words?.length).toBeLessThanOrEqual(121);
  });

  it("say what the details are about: the product's name, or the shop itself", () => {
    expect(subjectWords({ product: "Riz parfumé" })).toBe("Riz parfumé");
    expect(subjectWords({ product: null })).toBe("Présentation de la boutique");
  });

  it("say where the details stand, and the decision", () => {
    const standing = (at: Standing, product: string | null = "Riz parfumé") => standingWords({ product, standing: at });
    expect(standing("shown")).toBe("Ces détails sont encore sur le produit de la boutique.");
    expect(standing("replaced")).toBe(
      "Ces détails ne sont plus sur le produit. Une offre déjà envoyée ou de nouveaux détails de la boutique peuvent encore reprendre le même texte ou le même enregistrement.",
    );
    expect(standing("hidden")).toBe("Les acheteurs ne voient plus ces détails.");
    expect(standing("shown", null)).toBe("Ces détails sont encore ceux de la boutique.");
    expect(standing("replaced", null)).toBe(
      "Ces détails ne sont plus sur la page de la boutique. De nouveaux détails de la boutique peuvent encore reprendre le même texte ou le même enregistrement.",
    );
    expect(standing("hidden", null)).toBe("Les acheteurs ne voient plus ces détails.");
    expect(detailsOutcomeWords("kept")).toBe("Détails conservés");
    expect(detailsOutcomeWords("hidden")).toBe("Détails masqués");
  });
});
