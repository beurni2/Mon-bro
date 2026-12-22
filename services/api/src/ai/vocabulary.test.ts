// Which of Studio's terms the words hold (./vocabulary.ts; ai §5.2, §17; docs/plans/stage-2a-studio-ai.md
// section 3): a phrase's folded words as a run of the words', the last with a plural too, never part of a
// word; by place, a longer phrase first, at most CONTEXT_TERMS; each word one category or clarify term's.
import { describe, expect, it } from "vitest";
import { CONTEXT_TERMS, firstWords, runsOf, singular, termsIn, withoutPhrase, type HeldTerm } from "./vocabulary.ts";

const words = (text: string) => text.split(" ");

describe("runsOf", () => {
  it("finds a phrase as whole words, its last word also with a plural s or x", () => {
    const places = (said: string, phrase: string) => runsOf(words(said), phrase).map((run) => run.at);
    expect(places("un frigo samsung", "frigo")).toEqual([1]);
    expect(places("deux frigos", "frigo")).toEqual([1]);
    expect(places("des bateaux", "bateau")).toEqual([1]);
    expect(places("telephone double puce noir", "double puce")).toEqual([1]);
    expect(places("telephone double puces", "double puce")).toEqual([1]);
    expect(places("un frigo ou deux frigos", "frigo")).toEqual([1, 4]);
    expect(runsOf(words("un frigo ou deux frigos"), "frigo").map((run) => run.plural)).toEqual([false, true]);
    // Only the last word takes a plural; a phrase is never part of a word, nor split.
    expect(places("doubles puce", "double puce")).toEqual([]);
    expect(places("ordinaire", "ordi")).toEqual([]);
    expect(places("frigorifique", "frigo")).toEqual([]);
    expect(places("double carte puce", "double puce")).toEqual([]);
    expect(places("un frigo", "")).toEqual([]);
  });
});

describe("firstWords", () => {
  it("gives each word and each without its plural, once", () => {
    expect(firstWords(words("frigos frigo bateaux x tv"))).toEqual(["frigos", "frigo", "bateaux", "bateau", "x", "tv"]);
  });
});

describe("termsIn", () => {
  const held = (said: string, terms: readonly (readonly [HeldTerm["kind"], string])[]) =>
    termsIn(
      words(said),
      terms.map(([kind, folded]) => ({ kind, folded })),
    ).map((term) => term.folded);

  it("keeps the terms the words hold by their place, a longer phrase first at one place, at most ten", () => {
    const values = ["puce", "double puce", "double", "frigo", "clim"].map(
      (folded) => ["attribute_value", folded] as const,
    );
    expect(held("frigo et telephone double puce", values)).toEqual(["frigo", "double puce", "double", "puce"]);
    const many = Array.from({ length: CONTEXT_TERMS + 3 }, (_, n) => ["category", `mot${String(n)}`] as const);
    const all = held(many.map(([, folded]) => folded).join(" "), many);
    expect(all).toHaveLength(CONTEXT_TERMS);
    expect(all[0]).toBe("mot0");
  });

  it("gives a word to one category or clarify term: the longer phrase around it, or the one written as it is", () => {
    const portable = ["clarify", "portable"] as const;
    expect(held("une lampe portable", [portable, ["category", "lampe portable"]])).toEqual(["lampe portable"]);
    expect(
      held("un ecran plat", [
        ["clarify", "ecran plat"],
        ["category", "ecran"],
      ]),
    ).toEqual(["ecran plat"]);
    // Said again outside the longer phrase, it's held.
    expect(held("une lampe portable et un portable", [portable, ["category", "lampe portable"]])).toEqual([
      "lampe portable",
      "portable",
    ]);
    // Two terms a plural apart: "portables" is the one, "portable" the other.
    const both = [portable, ["category", "portables"] as const];
    expect(held("deux portables", both)).toEqual(["portables"]);
    expect(held("un portable", both)).toEqual(["portable"]);
    expect(held("deux portables", [portable])).toEqual(["portable"]);
    // A value term and a category term share their words.
    expect(
      held("un frigo americain", [
        ["category", "frigo"],
        ["attribute_value", "frigo americain"],
      ]),
    ).toEqual(["frigo americain", "frigo"]);
  });
});

describe("withoutPhrase", () => {
  it("leaves out the phrase's own words, with or without a plural", () => {
    expect(withoutPhrase(["ordinateur", "portable", "portables", "noir"], "portable")).toEqual(["ordinateur", "noir"]);
    expect(withoutPhrase(["grand", "ecran", "ecrans"], "grand ecran")).toEqual([]);
    // The words looked for have lost their plural; the phrase may keep its own.
    expect(withoutPhrase(["frigo", "noir"], "frigos")).toEqual(["noir"]);
  });
});

describe("singular", () => {
  it("takes the plural's ending off a word of five letters or more, and no more", () => {
    expect(["smartphones", "bateaux", "frigos", "smartphone"].map(singular)).toEqual([
      "smartphone",
      "bateau",
      "frigo",
      "smartphone",
    ]);
    expect(["bras", "prix", "riz", "gaz"].map(singular)).toEqual(["bras", "prix", "riz", "gaz"]);
  });
});
