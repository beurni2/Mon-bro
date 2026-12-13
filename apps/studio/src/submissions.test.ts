// S02's submissions v2 (src/submissions.ts): the queue's filters from an address and back, each
// row's link and group, the product as the shop's latest answer left it, whether Stage 1's accept
// still takes a proposal (FQ79's default), and the registration's words exactly as the API answered
// it (cat §6.2). The contract's own examples (packages/contracts, slice 2d) are read where they say
// what the API sends.
import { describe, expect, it } from "vitest";

import type { ProposalBody, SubmissionPageBody } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { withoutOperatorIds } from "./operators.ts";
import { t } from "./strings.ts";
import {
  conditionWord,
  cursorOf,
  describedLine,
  describedNow,
  filtersOf,
  groupWords,
  isDecided,
  NO_FILTER,
  queueHref,
  queuePath,
  registrationWords,
  sourceOf,
  stageOneAccepts,
  statusWord,
  SUBMISSION_STATUSES,
  submissionHref,
  submissionStatusOf,
} from "./submissions.ts";

const queue = withoutOperatorIds(contractExample("listStudioCatalogSubmissions", "waiting")) as SubmissionPageBody;
const approved = withoutOperatorIds(contractExample("decideCatalogSubmission", "approved")) as ProposalBody;
const stageOne = withoutOperatorIds(contractExample("getStudioCatalogProposal", "waiting")) as ProposalBody;

describe("the queue's filters", () => {
  it("reads the contract's seven states from a link, waiting for Studio first, and nothing else", () => {
    expect(SUBMISSION_STATUSES).toEqual([
      "submitted",
      "needs_information",
      "accepted",
      "matched",
      "resolved",
      "rejected",
      "withdrawn",
    ]);
    for (const status of SUBMISSION_STATUSES) expect(submissionStatusOf(status)).toBe(status);
    for (const value of [undefined, null, "", "SUBMITTED", "pending", "draft", ["submitted"]]) {
      expect(submissionStatusOf(value)).toBeNull();
    }
  });

  it("reads the two sources and nothing else", () => {
    expect(sourceOf("shop")).toBe("shop");
    expect(sourceOf("buyer")).toBe("buyer");
    for (const value of [undefined, "", "Shop", "merchant", ["buyer"]]) expect(sourceOf(value)).toBeNull();
  });

  it("words every state, each its own (T47), the ones Espace Pro shares in its words (FQ34)", () => {
    const words = SUBMISSION_STATUSES.map(statusWord);
    expect(new Set(words).size).toBe(SUBMISSION_STATUSES.length);
    expect(statusWord("submitted")).toBe("En revue");
    expect(statusWord("needs_information")).toBe("Informations demandées");
    expect(statusWord("withdrawn")).toBe("Retirée");
    expect(statusWord("resolved")).toBe("Résolue");
  });

  it("goes from an address to the filters and back, the page's cursor last", () => {
    const filters = filtersOf({ statut: "needs_information", source: "shop" });
    expect(filters).toEqual({ status: "needs_information", source: "shop" });
    expect(queueHref(filters)).toBe("/catalogue?statut=needs_information&source=shop");
    expect(queueHref(filters, "c_2")).toBe("/catalogue?statut=needs_information&source=shop&curseur=c_2");
    expect(queueHref(NO_FILTER)).toBe("/catalogue");
    expect(filtersOf({ statut: ["submitted"], source: "everyone" })).toEqual(NO_FILTER);
  });

  it("asks the API with the contract's names, never the address's", () => {
    expect(queuePath(NO_FILTER, null)).toBe("/v1/studio/catalog-submissions");
    expect(queuePath({ status: "resolved", source: "buyer" }, "abc")).toBe(
      "/v1/studio/catalog-submissions?status=resolved&source=buyer&cursor=abc",
    );
  });

  it("reads a cursor of 1 to 512 characters, else the first page", () => {
    expect(cursorOf("x")).toBe("x");
    expect(cursorOf("x".repeat(512))).toHaveLength(512);
    for (const value of [undefined, "", "x".repeat(513), ["a", "b"]]) expect(cursorOf(value)).toBeNull();
  });
});

describe("a row of the queue", () => {
  it("opens a shop's proposal and a buyer's suggestion each at its own page, the filters carried", () => {
    const [shop, buyer] = queue.items;
    if (shop === undefined || buyer === undefined) throw new Error("the contract's example lists two rows");
    expect(submissionHref(shop, NO_FILTER)).toBe("/catalogue/cpr_telesahel_43ts");
    expect(submissionHref(buyer, { status: "submitted", source: "buyer" })).toBe(
      "/catalogue/suggestions/csg_telesahel_43ts?file=submitted&source=buyer",
    );
    expect(submissionHref({ source: "shop", id: "a/b" }, NO_FILTER)).toBe("/catalogue/a%2Fb");
    expect(filtersOf({ file: "submitted", source: "buyer" }, "file")).toEqual({ status: "submitted", source: "buyer" });
  });

  it("counts the group with the submission itself, and says nothing for one alone", () => {
    expect(groupWords(1)).toBe(t("catalog.queue.grouped", { n: 2 }));
    expect(groupWords(1)).toBe("2 dossiers regroupés");
    for (const value of [0, -1, 1.5, Number.NaN]) expect(groupWords(value)).toBeNull();
  });

  it("names no buyer: the contract's buyer row holds its id and nothing of a person (T13)", () => {
    const buyer = queue.items.find((item) => item.source === "buyer");
    expect(Object.keys(buyer ?? {}).sort()).toEqual(
      ["category_id", "created_at", "duplicates", "id", "product_name", "source", "status"].sort(),
    );
  });
});

describe("a shop's proposal", () => {
  it("stands as the shop's latest answer corrected it, else as sent", () => {
    expect(approved.current).toBeDefined();
    expect(describedNow(approved)).toBe(approved.current);
    expect(describedNow({ proposed: approved.proposed })).toBe(approved.proposed);
  });

  it("reads in one line, its brand, model, pack and attributes in that order", () => {
    expect(describedLine(approved.proposed)).toBe("Télésahel\u00A0· 43TS\u00A0· À l’unité\u00A0· 43 pouces");
    // The contract's correction adds the Wi-Fi, a yes or no, which reads with its name.
    expect(describedLine(approved.current ?? approved.proposed)).toBe(
      "Télésahel\u00A0· 43TS\u00A0· À l’unité\u00A0· 43 pouces\u00A0· Wi-Fi\u00A0: Oui",
    );
    // Stage 1's rice names its brand and its pack, and no model or attribute.
    expect(describedLine(stageOne.proposed)).toBe("Marque du Marché\u00A0· sac de 5\u00A0kg");
  });

  it("counts as decided only once Studio decided it, never while waiting or withdrawn", () => {
    expect(SUBMISSION_STATUSES.filter(isDecided)).toEqual(["accepted", "matched", "resolved", "rejected"]);
  });

  it("words the condition sold", () => {
    expect(conditionWord("new")).toBe("Neuf");
    expect(conditionWord("used")).toBe("D’occasion");
  });

  it("is offered Stage 1's accept only when it states no more than Stage 1's description (FQ79)", () => {
    expect(stageOneAccepts(stageOne)).toBe(true);
    expect(stageOneAccepts({ ...stageOne, condition: "new" })).toBe(true);
    expect(stageOneAccepts({ ...stageOne, condition: "used" })).toBe(false);
    // The API refuses a proposal holding attributes, an empty list too (its `attributes IS NOT NULL`).
    expect(stageOneAccepts({ ...stageOne, proposed: { ...stageOne.proposed, attributes: [] } })).toBe(false);
    expect(stageOneAccepts({ ...stageOne, proposed: { ...stageOne.proposed, model: "43TS" } })).toBe(false);
    expect(stageOneAccepts({ ...stageOne, proposed: { ...stageOne.proposed, gtin: "12345678" } })).toBe(false);
    expect(stageOneAccepts({ ...stageOne, current: stageOne.proposed })).toBe(false);
    // The contract's v2 proposal states a model and attributes, and the shop corrected it.
    expect(stageOneAccepts(approved)).toBe(false);
  });

  it("says the registration as the API answered it, each reason its own words", () => {
    expect(registrationWords({ outcome: "registered", branch_product_id: "bpr_1" })).toBe(
      "Inscription créée à la boutique",
    );
    const reasons = ["no_consent", "not_as_described", "condition_not_allowed", "not_authorized"] as const;
    const words = reasons.map((reason) => registrationWords({ outcome: "not_registered", reason }));
    expect(new Set(words).size).toBe(reasons.length);
    for (const text of words) expect(text).toContain("Mes produits");
  });
});
