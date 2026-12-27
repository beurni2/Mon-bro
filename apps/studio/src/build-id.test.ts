// What the smoke tests leave out of a page before they look for the ids it shouldn't carry (e2e/build-id.ts, T9).
import { describe, expect, it } from "vitest";

import { withoutBuildId } from "../e2e/build-id.ts";

/** The end of a page's data, as Next 16.5 writes it. */
const page = (id: string) => String.raw`self.__next_f.push([1,"0:{\"d\":\"$undefined\",\"b\":\"${id}\"}\n"])`;

describe("withoutBuildId", () => {
  it("leaves out the build's id where Next writes it", () => {
    const sent = page("br_W7Y42K-y3foYY-f6-r");
    expect(sent).toContain('"br_');
    expect(withoutBuildId(sent, "br_W7Y42K-y3foYY-f6-r")).not.toContain("br_");
  });

  it("leaves out nothing else", () => {
    const branch = page("br_boutique_awa");
    expect(withoutBuildId(branch, "br_W7Y42K-y3foYY-f6-r")).toBe(branch);
    const elsewhere = String.raw`{\"branch\":\"br_W7Y42K-y3foYY-f6-r\"}`;
    expect(withoutBuildId(elsewhere, "br_W7Y42K-y3foYY-f6-r")).toBe(elsewhere);
  });
});
