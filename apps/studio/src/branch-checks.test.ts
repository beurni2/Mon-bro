// Nouvelles adresses' rules (src/branch-checks.ts; FQ146): the list's state and page, from an address to
// the API and back; an address's own; and when an approval opens it to buyers.
import { describe, expect, it } from "vitest";

import {
  CHECK_STATES,
  checkHref,
  checksHref,
  checksPath,
  isLetIn,
  placeInChecks,
  TO_EXAMINE,
} from "./branch-checks.ts";
import { STATUSES } from "./verification.ts";

const query = (href: string) => Object.fromEntries(new URL(href, "https://studio.test").searchParams);

describe("the list of new addresses", () => {
  it("opens on those that wait for Studio, and goes from an address to its state and page and back", () => {
    expect(placeInChecks({})).toEqual(TO_EXAMINE);
    expect(checksHref(TO_EXAMINE)).toBe("/boutiques/adresses");
    expect(query(checksPath(TO_EXAMINE))).toEqual({ state: "submitted" });
    for (const state of CHECK_STATES) {
      const at = { state, cursor: "c_2" };
      expect(placeInChecks(query(checksHref(at))), state).toEqual(at);
      expect(query(checksPath(at)), state).toEqual({ state, cursor: "c_2" });
    }
  });

  it("leaves out what the API doesn't list by: another word, an address not sent yet, several at once", () => {
    for (const statut of ["to_send", "restricted", "", ["approved", "rejected"]]) {
      expect(placeInChecks({ statut, curseur: "" })).toEqual(TO_EXAMINE);
    }
  });

  it("is carried by an address's own page, for the way back", () => {
    expect(checkHref("br_awa_pissy", TO_EXAMINE)).toBe("/boutiques/adresses/br_awa_pissy");
    expect(checkHref("br/x", { state: "rejected", cursor: "c_2" })).toBe(
      "/boutiques/adresses/br%2Fx?statut=rejected&curseur=c_2",
    );
  });
});

it("says an address approved meets buyers only with its shop's file approved, restricted or not", () => {
  expect(STATUSES.filter(isLetIn)).toEqual(["approved", "restricted"]);
});
