import { describe, expect, it } from "vitest";

import { fill } from "./index.ts";

const of = (sentence: string, name: string) => fill(sentence, () => name);

describe("a sentence that takes its values (T47)", () => {
  it("puts each in its place, and asks for it by its name", () => {
    const values: Record<string, string> = { n: "3", shop_name: "Boutique Awa" };
    expect(fill("{n} avis pour {shop_name}, {n} en tout", (name) => values[name] ?? "")).toBe(
      "3 avis pour Boutique Awa, 3 en tout",
    );
  });

  it("writes « d’ » before a vowel, accents and capitals too", () => {
    expect(of("Produits de {branch}", "Alimentation Wend Kuni")).toBe("Produits d’Alimentation Wend Kuni");
    expect(of("de {branch}", "Étoile du marché")).toBe("d’Étoile du marché");
    expect(of("De {branch}", "électro Ouaga")).toBe("D’électro Ouaga");
    expect(of("(de {name})", "Œufs du jour")).toBe("(d’Œufs du jour)");
    expect(of("budget IA de {month}", "août 2027")).toBe("budget IA d’août 2027");
  });

  it("keeps « de » before « ou » and a vowel, said « w »: the city, the names", () => {
    for (const name of ["Ouagadougou", "Ouaga Électro", "Ouédraogo", "OUÉDRAOGO"]) {
      expect(of("Zones de {locality}", name)).toBe(`Zones de ${name}`);
    }
    expect(of("Zones de {locality}", "Ouest")).toBe("Zones d’Ouest");
    expect(of("Produits de {branch}", "Ousmane et fils")).toBe("Produits d’Ousmane et fils");
  });

  it("keeps « de » before anything else, and any other word before a vowel", () => {
    for (const name of ["Boutique Awa", "Hadja Mode", "43 pouces", "", "« Awa »"]) {
      expect(of("Produits de {branch}", name)).toBe(`Produits de ${name}`);
    }
    expect(of("Prix de {name}", "2 $1 $& ici")).toBe("Prix de 2 $1 $& ici");
    expect(of("Grande {name}", "Awa")).toBe("Grande Awa");
    expect(of("le plan de{name}", "Awa")).toBe("le plan deAwa");
  });
});
