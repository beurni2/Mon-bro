// S02's submissions v2 (src/submissions.ts): the queue's filters from an address and back, each
// row's link and group, the product as the shop's latest answer left it, whether Stage 1's accept
// still takes a proposal (FQ79's default), and the registration's words exactly as the API answered
// it (cat §6.2). The contract's own examples (packages/contracts, slice 2d) are read where they say
// what the API sends.
import { describe, expect, it } from "vitest";

import type { ProposalBody, SubmissionPageBody } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { withoutOperatorIds } from "./operators.ts";
import {
  attributeFacts,
  conditionWord,
  cursorOf,
  describedNow,
  groupWords,
  isDecided,
  placeInQueue,
  queueHref,
  queuePath,
  registrationWords,
  sourceOf,
  statusWord,
  SUBMISSION_STATUSES,
  submissionHref,
  submissionStatusOf,
  WAITING,
} from "./submissions.ts";

const queue = withoutOperatorIds(contractExample("listStudioCatalogSubmissions", "waiting")) as SubmissionPageBody;
const approved = withoutOperatorIds(contractExample("decideCatalogSubmission", "approved")) as ProposalBody;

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

  it("words every state, each its own (T47): what waits for Studio as the shops' files say it, the others in the statuses' own words (FQ34)", () => {
    const words = SUBMISSION_STATUSES.map(statusWord);
    expect(new Set(words).size).toBe(SUBMISSION_STATUSES.length);
    expect(statusWord("submitted")).toBe("À examiner");
    expect(statusWord("needs_information")).toBe("Informations demandées");
    expect(statusWord("withdrawn")).toBe("Retirée");
    expect(statusWord("resolved")).toBe("Résolue");
  });

  it("opens on what waits for Studio, and goes from an address to the choices and back, the cursor last", () => {
    expect(placeInQueue({})).toEqual(WAITING);
    expect(queueHref(WAITING)).toBe("/catalogue");
    const at = placeInQueue({ statut: "needs_information", source: "shop", curseur: "c_2" });
    expect(at).toEqual({ status: "needs_information", source: "shop", cursor: "c_2" });
    expect(queueHref(at)).toBe("/catalogue?statut=needs_information&source=shop&curseur=c_2");
    const every = placeInQueue({ statut: "tous" });
    expect(every).toEqual({ status: null, source: null, cursor: null });
    expect(queueHref(every)).toBe("/catalogue?statut=tous");
    expect(placeInQueue({ statut: "submitted" })).toEqual(WAITING);
    expect(placeInQueue({ statut: ["rejected"], source: "everyone" })).toEqual(WAITING);
  });

  it("asks the API with the contract's names, never the address's", () => {
    expect(queuePath(WAITING)).toBe("/v1/studio/catalog-submissions?status=submitted");
    expect(queuePath({ status: null, source: null, cursor: null })).toBe("/v1/studio/catalog-submissions");
    expect(queuePath({ status: "resolved", source: "buyer", cursor: "abc" })).toBe(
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
  it("opens a shop's proposal and a buyer's suggestion each at its own page, where the list was carried", () => {
    const [shop, buyer] = queue.items;
    if (shop === undefined || buyer === undefined) throw new Error("the contract's example lists two rows");
    expect(submissionHref(shop, WAITING)).toBe("/catalogue/cpr_telesahel_43ts");
    const at = { status: "rejected", source: "buyer", cursor: "c_2" } as const;
    const href = submissionHref(buyer, at);
    expect(href).toBe("/catalogue/suggestions/csg_telesahel_43ts?statut=rejected&source=buyer&curseur=c_2");
    // The record's address says where the list was, as the list's own does.
    expect(placeInQueue(Object.fromEntries(new URL(href, "https://studio.test").searchParams))).toEqual(at);
    expect(submissionHref({ source: "shop", id: "a/b" }, WAITING)).toBe("/catalogue/a%2Fb");
  });

  it("counts the group with the submission itself, and says nothing for one alone", () => {
    expect(groupWords(1)).toBe("2 envois du même produit");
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

  it("says each attribute by its label", () => {
    expect(attributeFacts(approved.current?.attributes)).toEqual([
      { label: "Écran", value: "43 pouces" },
      { label: "Wi-Fi", value: "Oui" },
    ]);
    expect(attributeFacts(undefined)).toEqual([]);
  });

  it("counts as decided only once Studio decided it, never while waiting or withdrawn", () => {
    expect(SUBMISSION_STATUSES.filter(isDecided)).toEqual(["accepted", "matched", "resolved", "rejected"]);
  });

  it("words the condition sold", () => {
    expect(conditionWord("new")).toBe("Neuf");
    expect(conditionWord("used")).toBe("D’occasion");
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
