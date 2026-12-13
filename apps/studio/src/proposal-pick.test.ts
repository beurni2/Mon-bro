// What of a shop's proposal reaches the browser (src/proposal-pick.ts; T9): every field of the
// contract's StudioCatalogProposal and nothing else, at every level. The contract's examples come
// back whole (a field the contract adds fails here until it's chosen), and a field planted at each
// level is gone.
import { describe, expect, it } from "vitest";

import type { ProposalBody } from "./api.ts";
import { contractExamples } from "./contract-examples.ts";
import { withoutOperatorIds } from "./operators.ts";
import { pickProposal } from "./proposal-pick.ts";

const PLANTED = "PLANTED_+22600000002";

/** Every StudioCatalogProposal the contract's examples hold: the reads, the decisions' receipts and
 * Stage 1's list's items. */
function proposals(): { readonly name: string; readonly body: ProposalBody }[] {
  const found: { name: string; body: ProposalBody }[] = [];
  for (const operation of ["getStudioCatalogProposal", "decideCatalogProposal", "decideCatalogSubmission"]) {
    for (const [name, value] of Object.entries(contractExamples(operation))) {
      found.push({ name: `${operation}/${name}`, body: withoutOperatorIds(value) as ProposalBody });
    }
  }
  for (const [name, value] of Object.entries(contractExamples("listStudioCatalogProposals"))) {
    const items = (withoutOperatorIds(value) as { items: ProposalBody[] }).items;
    items.forEach((body, index) => found.push({ name: `listStudioCatalogProposals/${name}/${String(index)}`, body }));
  }
  return found;
}

/** A copy of the proposal with a field the contract doesn't name planted in every object it holds. */
function planted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(planted);
  if (typeof value !== "object" || value === null) return value;
  return {
    ...Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, planted(inner)])),
    buyer_phone: PLANTED,
  };
}

describe("a proposal on its way to the browser", () => {
  it("keeps every field of every proposal the contract's examples hold", () => {
    const all = proposals();
    expect(all.length).toBeGreaterThan(4);
    for (const { name, body } of all) expect(pickProposal(body), name).toStrictEqual(body);
  });

  it("keeps the v2 fields: the description now, the exchanges, the group, the consent and the registration", () => {
    const decided = proposals().find(({ name }) => name === "decideCatalogSubmission/approved")?.body;
    expect(decided?.current).toBeDefined();
    expect(decided?.exchanges?.length).toBeGreaterThan(0);
    expect(decided?.registration).toBeDefined();
    if (decided !== undefined) expect(pickProposal(decided)).toStrictEqual(decided);
  });

  it("leaves out a field the contract doesn't name, at every level (T9)", () => {
    for (const { name, body } of proposals()) {
      const picked = pickProposal(planted(body) as ProposalBody);
      expect(JSON.stringify(picked), name).not.toContain(PLANTED);
      expect(picked, name).toStrictEqual(body);
    }
  });

  it("keeps nothing of an operator but a name", () => {
    const decided = proposals().find(({ name }) => name === "decideCatalogSubmission/approved")?.body;
    if (decided === undefined) throw new Error("no approved example");
    const withId = {
      ...decided,
      decided_by: { display_name: "Ben", user_id: "usr_founder" },
    } as unknown as ProposalBody;
    expect(pickProposal(withId).decided_by).toStrictEqual({ display_name: "Ben" });
  });
});
