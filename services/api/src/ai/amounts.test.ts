// How people write numbers and amounts (./amounts.ts): what the validation takes as said, and what the search
// by meaning never reads (T8, T67, T68). ./query.test.ts holds the search's own cases.

import { describe, expect, it } from "vitest";
import { modelsApart, numbersIn, wholeNumbersIn, withoutAmounts } from "./amounts.ts";

describe("the numbers the words hold", () => {
  it("reads digits, groups of three and decimals as a buyer writes them", () => {
    const found = numbersIn("Écran 43 pouces, 1,5 kg, 185 000 F ou 185.000 FCFA, 2 pièces");
    for (const each of [43, 1.5, 185_000, 2]) expect(found.has(each)).toBe(true);
    expect(found.has(55)).toBe(false);
    expect(numbersIn("185\u202f000 F CFA").has(185_000)).toBe(true);
  });

  it("finds an amount beside another number", () => {
    for (const words of ["TV 43 / 165 000 F", "43 pouces = 165 000", "43, 165 000", "TV 43 165 000 F"]) {
      const found = numbersIn(words);
      expect([found.has(43), found.has(165_000)], words).toEqual([true, true]);
    }
    // A group of three belongs to the amount before it only when it has three digits.
    expect(numbersIn("12 1450").has(121_450)).toBe(false);
    expect(numbersIn("1 250 000 F").has(1_250_000)).toBe(true);
    for (const words of ["150, 000 F", "150. 000 F", "150_000 F"]) {
      expect([...wholeNumbersIn(words)], words).toEqual([150_000]);
      expect(numbersIn(words).has(150_000), words).toBe(true);
    }
  });

  it("never takes a part of a larger number", () => {
    for (const [words, part] of [
      ["150 000 F", 150],
      ["150 000 F", 0],
      ["60k maxi", 60],
      ["1,5 kg", 5],
      ["1,5 kg", 1],
      ["21 500", 1_500],
      ["43 150 mille", 43_150],
    ] as const) {
      expect(numbersIn(words).has(part), `${String(part)} / ${words}`).toBe(false);
    }
    // But both of two that stand side by side.
    expect([...numbersIn("43 150 mille")]).toEqual(expect.arrayContaining([43, 150_000]));
  });

  it("keeps a model's number and a storage apart from the number beside them", () => {
    for (const words of ["Novaphone A5 128 Go", "Spark 20 128 Go", "Spark 20 128gb"]) {
      const found = wholeNumbersIn(modelsApart(words));
      expect([found.has(128), found.has(5_128), found.has(20_128)], words).toEqual([true, false, false]);
    }
    expect([...wholeNumbersIn(modelsApart("150 000 F"))]).toEqual([150_000]);
  });

  it("reads thousands and millions as people write them", () => {
    const read: [string, number][] = [
      ["télé 150 mille", 150_000],
      ["ventilo 15 mil francs", 15_000],
      ["portable 60k", 60_000],
      ["70 K maximum", 70_000],
      ["22,5 mille", 22_500],
      ["1 million de francs", 1_000_000],
      ["1,1 million", 1_100_000],
      ["2 millions", 2_000_000],
      ["1,250 million", 1_250_000],
      ["moto 1 million 500", 1_500_000],
      ["1 million 200 mille 500", 1_200_500],
      ["moto 1,5M", 1_500_000],
      ["2 M FCFA", 2_000_000],
      ["1,5m fcfa", 1_500_000],
      ["25KFCFA", 25_000],
      ["60kcfa", 60_000],
      ["150 millefcfa", 150_000],
      ["7 mille 500F", 7_500],
      ["9k", 9_000],
      ["7,5k", 7_500],
      ["150 kf", 150_000],
      ["150 milles", 150_000],
      ["3 milliards", 3_000_000_000],
    ];
    for (const [words, amount] of read) {
      expect(numbersIn(words).has(amount), words).toBe(true);
      expect(wholeNumbersIn(words).has(amount), words).toBe(true);
    }
    // To the letter too, in case it's what is meant; a budget waits for a tap.
    expect(numbersIn("1 million 500").has(1_000_500)).toBe(true);
    // A screen's resolution is no price, but beside a word that sets one or a currency.
    expect([...numbersIn("TV 4K")]).toEqual([4]);
    expect([...numbersIn("TV 4K max 150000")]).toEqual([4, 150_000]);
    for (const words of ["un sac, budget 8k", "8k fcfa"]) {
      expect(numbersIn(words).has(8_000), words).toBe(true);
      expect(numbersIn(withoutAmounts(words)).has(8), words).toBe(false);
    }
    // A unit that only begins so isn't one.
    expect([...numbersIn("50 kg, 3 km, 12 mille-feuilles, 9 milligrammes")].sort((a, b) => a - b)).toEqual([
      3, 9, 12, 50, 12_000,
    ]);
  });
});

describe("the whole numbers of a shop's offer", () => {
  it("are each as written: never an amount's groups, never two numbers joined across a comma", () => {
    expect([...wholeNumbersIn("145 000 F, garantie 12 mois")]).toEqual([145_000, 12]);
    expect([...wholeNumbersIn("garantie 12, 145 000 F")]).toEqual([12, 145_000]);
    expect([...wholeNumbersIn("145.000 F")]).toEqual([145_000]);
    expect([...wholeNumbersIn("145\u202f000 F")]).toEqual([145_000]);
    for (const written of ["145'000 F", "145-000 F", "145/000 F"]) {
      expect([...wholeNumbersIn(written)], written).toEqual([145_000]);
    }
    expect([...wholeNumbersIn("64/128 Go")]).toEqual([64, 128]);
  });

  it("read an amount in thousands as that amount alone", () => {
    expect([...wholeNumbersIn("145 mille l'unité, 6 mois")]).toEqual([145_000, 6]);
    expect([...wholeNumbersIn("22,5 mille")]).toEqual([22_500]);
    expect([...wholeNumbersIn("60k")]).toEqual([60_000]);
    expect([...wholeNumbersIn("50 kg")]).toEqual([50]);
    expect([...wholeNumbersIn("TV 4K à 145 000")]).toEqual([4, 145_000]);
  });

  it("read an amount to its end, and never take what follows it for a part of it", () => {
    expect([...wholeNumbersIn("145 mille 500 F")]).toEqual([145_500]);
    expect([...wholeNumbersIn("15 mil 500")]).toEqual([15_500]);
    expect([...wholeNumbersIn("1 million 200 mille")]).toEqual([1_200_000]);
    expect([...wholeNumbersIn("60k 128 Go")]).toEqual([60_000, 128]);
    expect([...wholeNumbersIn("145 mille 128 Go")]).toEqual([145_000, 128]);
    expect([...wholeNumbersIn("145 mille 128 giga")]).toEqual([145_000, 128]);
    expect([...wholeNumbersIn("15 mille 220 V")]).toEqual([15_000, 220]);
    expect([...wholeNumbersIn("145 mille 720 heures")]).toEqual([145_000, 720]);
    expect([...wholeNumbersIn("7 mille 500F")]).toEqual([7_500]);
    expect([...wholeNumbersIn("1 million 500")]).toEqual([1_500_000]);
    expect([...wholeNumbersIn("1,5M, 6 mois")]).toEqual([1_500_000, 6]);
    expect([...wholeNumbersIn("câble 5M")]).toEqual([5_000_000, 5]);
    expect([...wholeNumbersIn("145 mille 12 mois")]).toEqual([145_000, 12]);
  });
});

describe("withoutAmounts", () => {
  // The two sides of T8: a budget the guidance takes from the words never reaches the embedding model.
  it("takes out every amount the validation would accept as a budget, however it's written and wherever it stands", () => {
    const nbsp = "\u202f";
    const amounts: [string, number][] = [
      ["150 000", 150_000],
      [`150${nbsp}000`, 150_000],
      ["150  000", 150_000],
      ["150.000", 150_000],
      ["150'000", 150_000],
      ["150-000", 150_000],
      ["150, 000", 150_000],
      ["150_000", 150_000],
      ["150000", 150_000],
      ["1 250 000", 1_250_000],
      ["6500", 6_500],
      ["9 000", 9_000],
      ["7 500", 7_500],
      ["150 mille", 150_000],
      ["150  mille", 150_000],
      ["150 milles", 150_000],
      ["15 mil", 15_000],
      ["15  mil", 15_000],
      ["145 mille 500", 145_500],
      ["60k", 60_000],
      ["60  k", 60_000],
      ["9k", 9_000],
      ["8 k", 8_000],
      ["7,5k", 7_500],
      ["150kf", 150_000],
      ["150kfcfa", 150_000],
      ["150 kfrs", 150_000],
      ["150millef", 150_000],
      ["7 mille 500F", 7_500],
      ["1 million 500", 1_500_000],
      ["2 m fcfa", 2_000_000],
      ["1,5 M FCFA", 1_500_000],
      ["1,5 million", 1_500_000],
      ["1 million 200 mille", 1_200_000],
      ["1,5M", 1_500_000],
      ["2M", 2_000_000],
    ];
    const places: ((amount: string) => string)[] = [
      (amount) => amount,
      (amount) => `une télé ${amount}`,
      (amount) => `une télé 43 pouces ${amount} neuve`,
      (amount) => `une télé neuve.${amount} max`,
      (amount) => `télé-${amount}`,
      (amount) => `télé${amount}`,
      (amount) => `budget ${amount}`,
      (amount) => `budget-${amount}`,
      (amount) => `${amount} maximum`,
      (amount) => `${amount} F CFA`,
      (amount) => `${amount}F`,
      (amount) => `${amount}-F`,
      (amount) => `du riz à ${amount} l'unité`,
      (amount) => `du riz à ${amount} l’unité`,
      (amount) => `${amount}/pièce`,
      (amount) => `${amount} MP`,
      (amount) => `(${amount}) une télé 4K`,
      // Joined to a word, whatever its capitals; and « l » that isn't litres.
      ...["Riz", "RIZ", "À", "TV", "PC", "Sac", "5 KG", "5KG", "LG", "JBL"].flatMap((joined) => [
        (amount: string) => `${joined}${amount} svp`,
        (amount: string) => `${joined}-${amount} svp`,
      ]),
      (amount) => `riz ${amount}-Max`,
      (amount) => `riz ${amount}-À débattre`,
      (amount) => `du riz à ${amount} l unité`,
      (amount) => `du riz à ${amount} l un`,
      (amount) => `du riz à ${amount} l´unité`,
      (amount) => `du riz à ${amount} l\`unité`,
      (amount) => `du riz à ${amount} l pièce`,
      (amount) => `pour ${amount} ça va`,
      (amount) => `${amount} va bien`,
      (amount) => `${amount} ma télé`,
      // Before a size of three figures, and after a model.
      (amount) => `huile ${amount} 500 ml`,
      (amount) => `ampoule ${amount} 100 W neuve`,
      (amount) => `smartphone ${amount} 128 Go`,
      (amount) => `Kora X2 ${amount}`,
      (amount) => `Kora X2 ${amount} 128`,
      (amount) => `Kora X2 ${amount} 128 Go`,
    ];
    for (const [amount, value] of amounts) {
      for (const place of places) {
        const words = place(amount);
        const left = withoutAmounts(words);
        // A price in F CFA is a multiple of 5: « X2 128 » is a model and its storage.
        expect(
          [...numbersIn(left)].filter((number) => number >= 1_000 && number % 5 === 0),
          `${words} leaves ${left}`,
        ).toEqual([]);
        // Nor its figures without their magnitude, but for a glued letter that hides it from both.
        if (numbersIn(words).has(value)) {
          expect(numbersIn(left).has(value / 1_000), `${words} leaves ${left}`).toBe(false);
        }
      }
    }
    // And the plain ways are ones the validation accepts.
    for (const [amount, value] of amounts) expect(numbersIn(`une télé ${amount} max`).has(value), amount).toBe(true);
  });

  it("leaves the cereal, and takes « mil » out of an amount spelled out", () => {
    expect(withoutAmounts("un sac de mil 25 kg")).toBe("un sac de mil 25 kg");
    expect(withoutAmounts("un ventilateur quinze mil francs")).toBe("un ventilateur quinze");
    expect(withoutAmounts("un ventilateur quinze mil")).toBe("un ventilateur quinze");
  });

  it("keeps a model's number joined to its code, and no price joined to a word", () => {
    expect(withoutAmounts("Tecno RT-2000 noir")).toBe("Tecno RT-2000 noir");
    expect(withoutAmounts("riz-5000")).toBe("riz-");
    expect(withoutAmounts("TV-150000")).toBe("TV-");
    expect(withoutAmounts("TV-5000")).toBe("TV-");
    for (const kept of [
      "Kora X2 128 neuf",
      "samsung a15 128",
      "appareil photo 2000D",
      "Core i5 8250U",
      "TV 1080p",
      "écran 1920x1080",
      "iPhone 13 128",
      "redmi note 13 256 neuf",
      "onduleur 1000VA",
      "onduleur 1000 VA",
      "ampoule 1000lm",
      "batterie 3000mA",
      "batterie 3000 mA",
      "onduleur 1000va",
      "sac de 1000g",
      "cuve 1000 l",
      "cuve 5 000 litres",
    ]) {
      expect(withoutAmounts(kept)).toBe(kept);
    }
    expect(withoutAmounts("TV5 000")).toBe("TV");
    expect(withoutAmounts("ventilateur 5000/pièce")).toBe("ventilateur /pièce");
  });

  it("takes a price's cents with it", () => {
    expect(withoutAmounts("riz 18 500,00 F")).toBe("riz");
  });

  it("keeps the size a price runs into, without the price", () => {
    expect(withoutAmounts("huile 9 000 500 ml")).toBe("huile 500 ml");
    expect(withoutAmounts("ampoule 5 000 100 W")).toBe("ampoule 100 W");
    expect(withoutAmounts("ventilateur 7 500 220 V")).toBe("ventilateur 220 V");
    expect(withoutAmounts("écran 82 500 144 Hz")).toBe("écran 144 Hz");
    expect(withoutAmounts("matelas 35 mille 140 cm")).toBe("matelas 140 cm");
    expect(withoutAmounts("smartphone 150 000 128 Go")).toBe("smartphone 128 Go");
    expect(withoutAmounts("smartphone 85 mille 128 giga")).toBe("smartphone 128 giga");
    expect(withoutAmounts("climatiseur 150 000 000 BTU")).toBe("climatiseur BTU");
  });
});
