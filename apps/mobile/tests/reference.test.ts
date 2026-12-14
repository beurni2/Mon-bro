// A request's short reference (FQ48; src/ui/reference.ts) as a screen shows it and as a screen
// reader says it. The screens' tests build their expected words with these helpers, so their exact
// output is pinned here, character by character.
import { shownReference, spokenReference } from "../src/ui/reference.ts";

test("shown, a word joiner (U+2060) on each side of the hyphen keeps the reference on one line", () => {
  expect(shownReference("P3VN-8JRC")).toBe("P3VN\u2060-\u20608JRC");
  // Spelled out, in case an editor shows the joiners as nothing at all: no other sign is added.
  expect(shownReference("P3VN-8JRC").replace(/\u2060/gu, "<WJ>")).toBe("P3VN<WJ>-<WJ>8JRC");
  expect(shownReference("P3VN-8JRC")).toHaveLength(11);
});

test("said, each letter and digit apart and the two groups apart, never as a word", () => {
  expect(spokenReference("P3VN-8JRC")).toBe("P 3 V N, 8 J R C");
  expect(spokenReference("RCH2-K4TX")).toBe("R C H 2, K 4 T X");
});
