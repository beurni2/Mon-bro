import { describe, expect, it } from "vitest";
import { termOf } from "./unmet.ts";

describe("termOf (FQ94)", () => {
  it("keeps a product's name", () => {
    expect(termOf("ventilateur sur pied")).toBe("ventilateur sur pied");
    expect(termOf("chargeur")).toBe("chargeur");
  });
  it("takes the words around a product's name off both ends, never from the middle", () => {
    expect(termOf("bonjour je cherche un ventilateur sur pied svp")).toBe("ventilateur sur pied");
    expect(termOf("j ai besoin d une machine a laver pas cher")).toBe("machine a laver");
    expect(termOf("lit pour bebe")).toBe("lit pour bebe");
  });
  it("keeps nothing of words that hold a number in words, a budget or a phone said aloud (T8, T68)", () => {
    for (const said of [
      "cinquante",
      "budget est de cent vingt",
      "frigo a cent cinquante",
      "soixante douze trente quarante cinq",
      "deux millions",
      "frigo dixmille francs",
      "awa soixantedix douze",
      "vingtetun carreaux",
      "une centaine de mille",
      "awa arobase gmail",
    ])
      expect(termOf(said), said).toBeNull();
    // Millet, and new: no number.
    expect(termOf("farine de petit mil")).toBe("farine de petit mil");
    expect(termOf("telephone neuf tecno")).toBe("telephone neuf tecno");
  });
  it("takes out every word holding a digit", () => {
    expect(termOf("tele 43 pouces")).toBe("tele pouces");
    expect(termOf("tecno rt2000 noir")).toBe("tecno noir");
    expect(termOf("6001234567890")).toBeNull();
  });
  it("keeps nothing of words around nothing, nor of nothing", () => {
    expect(termOf("je cherche un")).toBeNull();
    expect(termOf("")).toBeNull();
  });
  it("keeps five words, and nothing of a sentence", () => {
    expect(termOf("moulin mais electrique double grille")).toBe("moulin mais electrique double grille");
    expect(termOf("moulin mais electrique double grille inox")).toBeNull();
    expect(termOf("je veux offrir un cadeau special a ma mere awa a zogona")).toBeNull();
  });
  it("keeps nothing longer than 80 characters", () => {
    expect(termOf("a".repeat(2) + "b".repeat(78))).toHaveLength(80);
    expect(termOf("b".repeat(81))).toBeNull();
  });
});
