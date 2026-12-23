// A model's answer read as facts, each looked for in the words (ADR-069; T67;
// docs/plans/stage-2a-guidance-shape.md): what the words don't hold was said by nobody, and is left out.
import { describe, expect, it } from "vitest";
import {
  ABOUT,
  alike,
  carriedAt,
  contentOf,
  factsIn,
  MAX_FACTS,
  negationOf,
  notKnown,
  numberSaid,
  runOf,
  wordsOf,
} from "./facts.ts";

const fact = (said: string, value: unknown = true, what = "wifi", how = "must") => ({ said, what, how, value });
const read = (words: string, ...facts: unknown[]) => {
  const answer = factsIn(JSON.stringify({ facts }), words);
  if ("broken" in answer) throw new Error(answer.broken);
  return answer;
};
const kept = (words: string, said: string) => read(words, fact(said)).facts.length === 1;
const all = (text: string) => {
  const words = wordsOf(text);
  return { words, at: [...words.keys()] };
};

describe("a quote", () => {
  it("is found whatever its accents, capitals, signs and spaces, with or without a plural, in any order", () => {
    const words = "Une TÉLÉ 43 pouces, avec le Wi-Fi, 150 000 F CFA maxi";
    for (const said of [
      "télé",
      "tele 43 pouce",
      "wifi",
      "WI-FI",
      "150000",
      "150.000 f cfa",
      "maximum 150 000",
      words,
    ]) {
      expect(kept(words, said), said).toBe(true);
    }
    // Its own places, in the words' order: from there on the server reads the words, never the quote.
    expect(read(words, fact("maxi 150 000")).facts[0]?.at).toEqual([8, 9, 12]);
  });

  it("finds a number apart from its unit, and a model's name whole", () => {
    const words = "tecno A05s 128go, 4x25kg de riz, 60000f max, 43p, 60k";
    for (const said of ["128", "128 Go", "128go", "4", "25", "25kg", "60000", "60 000 F", "43", "60", "A05s", "a05"]) {
      expect(kept(words, said), said).toBe(true);
    }
    for (const said of ["05", "28", "5 kg", "x3"]) expect(kept(words, said), said).toBe(false);
  });

  it("is refused when the words don't hold one of its words, whole", () => {
    const words = "je cherche une télé, 21 500 F";
    for (const said of ["frigo", "télé neuve", "1500", "1 500", "500 F CFA", "", " ?! "]) {
      expect(kept(words, said), said).toBe(false);
    }
    expect(read(words, fact("télé"), fact("noir"), fact("43 pouces"))).toMatchObject({ invented: 2, problems: [] });
  });

  it("takes a word cut short, with its ending, or with one letter wrong when it's long; a figure only as it is", () => {
    for (const [one, other] of [
      ["maxi", "maximum"],
      ["noir", "noire"],
      ["frigos", "frigo"],
      ["televizeur", "televiseur"],
      ["refrigrateur", "refrigerateur"],
    ] as const) {
      expect(alike(one, other), one).toBe(true);
      expect(alike(other, one), other).toBe(true);
    }
    for (const [one, other] of [
      ["neuf", "neuve"],
      ["riz", "ri"],
      ["bleu", "blanc"],
      ["tele", "telephone"],
      ["port", "portable"],
      ["rouge", "bouge"],
      ["150000", "150001"],
      ["spark20", "spark21"],
      ["43", "433"],
      ["1500", "150"],
      ["a05", "a055"],
    ] as const) {
      expect(alike(one, other), one).toBe(false);
    }
  });
});

describe("the words at a place", () => {
  it("are in clauses, which a sign that ends one, a bracket or « mais » begins", () => {
    const clauses = (text: string) => wordsOf(text).map((word) => word.clause);
    expect(clauses("une télé, 43 pouces")).toEqual([1, 1, 2, 2]);
    expect(clauses("une télé(43 pouces)noire")).toEqual([1, 1, 2, 2, 3]);
    expect(clauses("une télé mais noire")).toEqual([1, 1, 2, 2]);
    // Not a number's own signs, nor « mais » where a clause has just begun.
    expect(clauses("6,5 pouces, mais noire")).toEqual([1, 1, 1, 2, 2]);
  });

  it("hold a phrase whole, one word after another, or a name's words in any order, small ones aside", () => {
    const { words, at } = all("un riz de Bagré long, seconde fois, main levée, wi-fi");
    expect(runOf(words, at, "Wi-Fi")).toEqual([9, 10]);
    expect(runOf(words, at, "wifi")).toEqual([9, 10]);
    expect(runOf(words, at, "seconde main")).toBeNull();
    expect(carriedAt(words, at, "Riz long")).toEqual([1, 4]);
    expect(carriedAt(words, at, "Riz long de Bagré")).toEqual([1, 3, 4]);
    // One of a name's words isn't the name.
    expect(carriedAt(words, at, "Riz parfumé")).toBeNull();
    expect(carriedAt(words, at.slice(2), "Riz long")).toBeNull();
    // Nor are its words apart: « double caméra avec carte sim » isn't « Double SIM ».
    const sim = all("double caméra avec carte sim, gris très clair");
    expect(carriedAt(sim.words, sim.at, "Double SIM")).toBeNull();
    expect(carriedAt(sim.words, sim.at, "Gris clair")).toEqual([5, 7]);
    expect(carriedAt(words, at, "")).toBeNull();
  });
});

describe("a negation", () => {
  /** What the words' negations do to « wifi », or to `name`, beside other names the context gives. */
  const of = (text: string, name = "wifi", names = ["Bluetooth", "noir", "blanc", "occasion"]) => {
    const { words, at } = all(text);
    const core = carriedAt(words, at, name);
    if (core === null) throw new Error(name);
    return negationOf(words, core, names);
  };

  it("just before the words refuses them, small words between, misspelt or not", () => {
    for (const text of [
      "une télé sans wifi",
      "pas de wifi",
      "je ne veux pas le wifi",
      "aucun wifi",
      "aucune wifi",
      "jamais de wifi",
      "ni bluetooth ni wifi",
      "sauf le wifi",
      "tout sauf wifi",
      "excepté le wifi",
      "hormis le wifi",
      "pas du tout de wifi",
      "rien de wifi",
      "j'aime pas trop le wifi",
      "pa de wifi",
      "san wifi",
      "ss wifi",
      "une télé noire, sans le wifi, neuve",
      "avec bluetooth mais sans wifi",
      "un écran (pas de wifi)",
    ]) {
      expect(of(text), text).toBe("refused");
    }
  });

  it("of what they don't need isn't a refusal", () => {
    for (const text of [
      "pas besoin de wifi",
      "pas forcément le wifi",
      "pas obligatoirement le wifi",
      "pas vraiment besoin du wifi",
      "même sans wifi",
      "avec ou sans wifi",
    ]) {
      expect(of(text), text).toBe("unneeded");
    }
  });

  it("that is « non » refuses them or puts them right", () => {
    expect(of("32 pouces, non 43 pouces", "43")).toBe("corrected");
    expect(of("32 pouces non 43", "43")).toBe("corrected");
    expect(of("de l'huile non raffinée", "raffinée")).toBe("corrected");
  });

  it("that may be about them, in their clause or opening the next, leaves them in doubt", () => {
    for (const text of [
      "le wifi n'est pas nécessaire",
      "wifi non",
      "wifi : non",
      "wifi, non",
      "wifi (pas obligé)",
      "wifi, c'est pas obligé",
      "wifi mais pas obligé",
      "wifi, mais pas obligé",
      "wifi 43, non",
      "le wifi c'est pas la peine",
      "le wifi c'est pas une obligation",
      "le wifi pas l'essentiel",
      "avec wifi ou sans",
      "sans connexion wifi",
      "sans bluetooth ou wifi",
      "sans bluetooth et wifi",
      "pas noir et wifi",
      "je ne veux pas une télé et le wifi",
      "je ne sais pas si le wifi est important",
      "pourquoi pas le wifi",
      // « Je ne sais pas » leaves its whole clause in doubt, whatever comes just after it.
      "je ne sais pas noir ou le wifi",
      "le wifi je ne sais pas noir ou blanc",
    ]) {
      expect(of(text), text).toBe("doubtful");
    }
  });

  it("does nothing when it's about something else, in another clause or an idiom", () => {
    for (const text of [
      // Another name the context gives, or a new thing.
      "wifi sans bluetooth",
      "wifi sans antenne",
      "wifi rien d'autre",
      "wifi, sans antenne",
      "wifi pas noir",
      "wifi, pas noir",
      "wifi, pas de bluetooth",
      "une wifi pas de bluetooth",
      "wifi pas une tablette",
      "sans bluetooth avec wifi",
      "sans antenne avec wifi",
      "pas noir wifi",
      // Another clause.
      "écran, non, wifi",
      "une télé, le port, pas obligé, wifi",
      "wifi, 43 pouces, pas obligé",
      "wifi 43 pouces, non",
      "wifi, 43 pouces pas obligé",
      "le port je ne sais pas. Le wifi oui",
      "pas de bluetooth mais le wifi",
      "non je veux le wifi",
      // « Pas cher », « pas plus de ».
      "une télé pas cher avec wifi",
      "une télé pas trop grande et wifi",
      "pas mal ce wifi",
      "pas grave wifi",
      "aucune idée, wifi",
      "wifi, jamais utilisé",
      "le wifi, pas plus de 90 000",
      "le wifi pas moins de 90 000",
    ]) {
      expect(of(text), text).toBeUndefined();
    }
  });

  it("inside a name refuses nothing, and between its words leaves them in doubt", () => {
    expect(of("des écouteurs sans fil", "Sans fil")).toBeUndefined();
    expect(of("du lait sans poudre", "Lait en poudre")).toBe("doubtful");
  });
});

describe("words around a quote", () => {
  it("say what it's about, small words and negations aside", () => {
    const { words, at } = all("pas le Novaphone A5");
    expect(contentOf(words, at)).toEqual([2, 3]);
    expect(contentOf(words, [0, 1])).toEqual([0, 1]);
  });

  it("say they don't know it, in its clause or the one beside", () => {
    const known = (text: string, quote: string) => {
      const { words, at } = all(text);
      return !notKnown(words, carriedAt(words, at, quote) ?? []);
    };
    for (const text of [
      "je ne connais pas la taille",
      "la taille, je ne sais pas",
      "la taille aucune idée",
      "la taille, peu importe",
      "ça m'est égal, la taille",
      "j'ignore la taille",
      "je sais plus la taille",
      "je connais rien en taille",
    ]) {
      expect(known(text, "taille"), text).toBe(false);
    }
    expect(known("je ne sais pas combien de pouces", "sais pas")).toBe(false);
    for (const text of ["en grande taille", "je sais la taille", "je ne sais pas, une télé, neuve, grande taille"]) {
      expect(known(text, "taille"), text).toBe(true);
    }
    // Nor of something else, which the words after « peu importe » say, or those before it.
    for (const text of [
      "une grande taille, peu importe la couleur",
      "une grande taille peu importe la couleur",
      "grande taille, je ne connais pas la marque",
      "la couleur aucune idée, grande taille",
      "la couleur importe peu, grande taille",
    ]) {
      expect(known(text, "taille"), text).toBe(true);
    }
  });
});

describe("an answer's shape", () => {
  it("is one list of facts and nothing beside it", () => {
    for (const [text, code] of [
      ["Voici : {", "not_json"],
      ["[1]", "not_object"],
      ["null", "not_object"],
      ["{}", "facts"],
      ['{"facts":{}}', "facts"],
      ['{"facts":[],"next":"publish_request"}', "facts"],
      [JSON.stringify({ facts: Array.from({ length: MAX_FACTS + 1 }, () => fact("wifi")) }), "facts"],
    ] as const) {
      expect(factsIn(text, "wifi")).toEqual({ broken: code });
    }
  });

  it("names a fact that isn't its own keys, and keeps the others; one that says no « how » is needed", () => {
    expect(read("wifi", { said: "wifi", what: "wifi", value: true }).facts).toEqual(read("wifi", fact("wifi")).facts);
    const good = fact("wifi");
    const wrong = [
      { ...good, note: "Achetez chez Bobo" },
      { said: "wifi", what: "wifi", how: "must" },
      { ...good, how: "explicit" },
      { ...good, how: null },
      { ...good, value: { id: "cat_tv" } },
      { ...good, said: 43 },
      "wifi",
      null,
    ];
    for (const each of wrong) {
      expect(read("wifi", each, good), JSON.stringify(each)).toMatchObject({ problems: ["fact"], invented: 0 });
      expect(read("wifi", each, good).facts).toHaveLength(1);
    }
  });

  it("names what a fact is about in capitals, which no attribute's key is (the contract's pattern)", () => {
    for (const name of Object.values(ABOUT).flat()) expect(name).toMatch(/^[A-Z]+$/u);
  });
});

describe("a number said", () => {
  /** How `text`, the words when none are given, says `value`, by the fact that quotes `quote`. */
  const said = (quote: string, value: number, text = quote) => {
    const [fact] = read(text, { said: quote, what: "BUDGET", value }).facts;
    if (fact === undefined) throw new Error(quote);
    return numberSaid(fact, wordsOf(text), text, value);
  };

  it("in figures, in letters, or not at all", () => {
    expect(said("43 pouces", 43)).toBe("explicit");
    expect(said("150 mille", 150_000)).toBe("explicit");
    expect(said("6,5 pouces", 6.5)).toBe("explicit");
    expect(said("quarante-trois pouces", 43)).toBe("inferred");
    expect(said("cent cinquante mille", 150_000)).toBe("inferred");
    expect(said("neuf téléphones", 9)).toBe("inferred");
    expect(said("43 pouces", 55)).toBeNull();
    expect(said("un grand écran neuf", 55)).toBeNull();
    expect(said("un grand écran", 9)).toBeNull();
  });

  it("by its figures alone, glued to a unit, a currency or a thousand", () => {
    expect(said("128", 128, "téléphone 128go 60000f max")).toBe("explicit");
    expect(said("60000", 60_000, "téléphone 128go 60000f max")).toBe("explicit");
    expect(said("60", 60_000, "60k maxi")).toBe("explicit");
    expect(said("200", 200_000, "frigo 200 litres, 200 mille maximum")).toBe("explicit");
    expect(said("2", 2, "Téléphone x2")).toBe("inferred");
    expect(said("150", 150_000, "150 mille maxi")).toBe("explicit");
    expect(said("25", 25, "4x25kg")).toBe("explicit");
  });

  it("must be the words' too, never the quote's alone, nor a part of a larger one", () => {
    expect(
      numberSaid({ said: "43 pouces", at: [3] }, wordsOf("une télé 32 pouces"), "une télé 32 pouces", 43),
    ).toBeNull();
    expect(said("150", 150, "150 000 F")).toBeNull();
    expect(said("60", 60, "60k maxi")).toBeNull();
    expect(said("5 kg", 5, "1,5 kg")).toBeNull();
  });

  it("waits when its figures may be read another way, a model's number and a storage aside", () => {
    expect(said("43 165 000", 165_000)).toBe("inferred");
    expect(said("A43", 43, "un Samsung A43")).toBe("inferred");
    for (const text of ["un Novaphone A5 128 Go", "Tecno Spark 20 128 Go", "Redmi 13 256go"]) {
      expect(said(text.slice(-6), text.includes("256") ? 256 : 128, text), text).toBe("explicit");
    }
  });
});
