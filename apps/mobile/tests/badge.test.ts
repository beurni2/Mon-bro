// A badge's words on a pill: a word of one letter keeps to the next, so Android can't leave « À »
// alone on the pill's line (ad54963's shots of M05's F18 read « À » for « À reconfirmer »).
import { keepShortWords } from "../src/ui/Card.tsx";

test("a word of one letter keeps to the word after it", () => {
  expect(keepShortWords("À reconfirmer")).toBe("À\u00A0reconfirmer");
  expect(keepShortWords("À l’unité")).toBe("À\u00A0l’unité");
  expect(keepShortWords("Livré à Gounghin")).toBe("Livré à\u00A0Gounghin");
  expect(keepShortWords("Plan y compris")).toBe("Plan y\u00A0compris");
});

test("other words, separators, figures and a last letter are left as they are", () => {
  for (const label of ["Votre produit correspondant", "Rôle · Vente", "Offre envoyée", "Lot de 2 x", "Taille M", "À"]) {
    expect(keepShortWords(label)).toBe(label);
  }
});
