// What a decision's form asks (src/decision.ts): only "confirm" sends it.
import { describe, expect, it } from "vitest";

import { decisionStepOf } from "./decision.ts";

describe("a decision's step", () => {
  it("is what its button says, and only shows the decision for anything else", () => {
    expect(decisionStepOf("confirm")).toBe("confirm");
    expect(decisionStepOf("edit")).toBe("edit");
    for (const value of ["review", "", "send", null, undefined, 1, ["confirm"]]) {
      expect(decisionStepOf(value)).toBe("review");
    }
  });
});
