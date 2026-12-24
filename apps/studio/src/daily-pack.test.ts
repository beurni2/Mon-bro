// src/daily-pack.ts: what a followed product's counts show, a count the API doesn't give left out; what
// a record lacks, each in words; and which product Studio offers to follow.
import { describe, expect, it } from "vitest";

import type { CatalogEntryBody } from "./api.ts";
import { comparable, dailyEnds, dailyUseFacts, dailyUseOf, gapLines, lacksWhatIsFixed } from "./daily-pack.ts";

describe("what rests on a followed product", () => {
  it("keeps the counts alone, each checked (T8, T9)", () => {
    const use = { registrations: 2, prices: 0, price_inquiries: 1, price_alerts: 3 };
    expect(dailyUseOf({ ...use, buyers: ["usr_deb"], target_xof: 14_000 })).toEqual(use);
    expect(dailyUseOf({ registrations: 2, prices: -1, price_inquiries: 1.5, price_alerts: "3" })).toEqual({
      registrations: 2,
    });
    expect(dailyUseOf(undefined)).toBeNull();
    expect(dailyUseOf({ prices: 2 })).toBeNull();
  });

  it("says zero when it's counted, and nothing when it isn't counted yet", () => {
    expect(dailyUseFacts({ registrations: 2, prices: 0 })).toEqual([
      { label: "Prix confirmés en cours", value: 0, figure: true },
    ]);
    expect(dailyUseFacts({ registrations: 2 })).toEqual([]);
  });

  it("says what ends for buyers of what the API counts alone", () => {
    expect([undefined, { registrations: 2, prices: 1 }].map(dailyEnds)).toEqual([[], []]);
    expect(dailyEnds({ registrations: 2, price_inquiries: 0 })).toEqual([
      "Les demandes de prix ouvertes se terminent.",
    ]);
    expect(dailyEnds({ registrations: 2, price_inquiries: 1, price_alerts: 3 })).toHaveLength(2);
  });
});

describe("what a record lacks to be compared", () => {
  it("names each attribute by its category's words, or by its key", () => {
    const labels = new Map([["qualite", "Qualité"]]);
    expect(
      gapLines(
        [
          { kind: "attribute", attribute_key: "qualite" },
          { kind: "attribute", attribute_key: "origine" },
          { kind: "size" },
          { kind: "unpublished" },
        ],
        labels,
      ),
    ).toEqual([
      "Qualité",
      "origine",
      "La marque et la référence fabricant, ou la contenance (poids ou volume)",
      "Une version publiée",
    ]);
  });
  it("tells what its published version fixes, which another product must state, from what its record can gain", () => {
    expect(lacksWhatIsFixed([{ kind: "attribute", attribute_key: "origine" }, { kind: "new_condition" }])).toBe(false);
    expect(lacksWhatIsFixed([{ kind: "new_condition" }, { kind: "size" }])).toBe(true);
    expect(lacksWhatIsFixed([{ kind: "model_or_size" }])).toBe(true);
  });
});

describe("the product Studio offers to follow", () => {
  const variant = { kind: "variant", state: "published", daily_pack: { followed: false, gaps: [] } };
  const is = (fields: object) => comparable({ ...variant, ...fields } as unknown as CatalogEntryBody);
  it("is a published variant, once the API says whether it's followed (cat §2.2)", () => {
    expect(is({})).toBe(true);
    expect(is({ kind: "family" })).toBe(false);
    expect(is({ state: "archived" })).toBe(false);
    expect(is({ state: "draft" })).toBe(false);
    expect(is({ daily_pack: undefined })).toBe(false);
  });
});
