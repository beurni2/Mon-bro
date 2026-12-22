// What of the buyer's words the embedding model reads (./query.ts; T8, T68): every amount and contact
// detail's mark out, the words and sizes a product is found by kept; and the key its vector is kept under, one account's and one session's.
import { describe, expect, it } from "vitest";
import { modelFor } from "./models.ts";
import { queryKey, queryText } from "./query.ts";

describe("queryText", () => {
  it("takes out an amount next to its currency, however it's written", () => {
    expect(queryText("Téléviseur 55 pouces à 150 000 F CFA")).toBe("Téléviseur 55 pouces à");
    expect(queryText("frigo 200 000 FCFA")).toBe("frigo");
    expect(queryText("frigo 200\u202f000\u00a0F")).toBe("frigo");
    expect(queryText("riz 25 kg 17 500 francs")).toBe("riz 25 kg");
    expect(queryText("ventilateur 15000f")).toBe("ventilateur");
    expect(queryText("ventilateur 15.000 XOF svp")).toBe("ventilateur svp");
  });

  it("takes out the number after a word that sets a ceiling, and keeps the word", () => {
    expect(queryText("un téléviseur maximum 90 000")).toBe("un téléviseur maximum");
    expect(queryText("budget : 75000, un frigo")).toBe("budget , un frigo");
    expect(queryText("moins de 60 un ventilateur")).toBe("moins de un ventilateur");
    expect(queryText("pas plus de 120 000 pour un panneau")).toBe("pas plus de pour un panneau");
    expect(queryText("jusqu'à 50k")).toBe("jusqu'à");
  });

  it("takes out any number of 1 000 or more on its own, and thousands written with k or mille", () => {
    expect(queryText("téléphone 85 000")).toBe("téléphone");
    expect(queryText("téléphone 85000 neuf")).toBe("téléphone neuf");
    expect(queryText("j'ai 50k pour une télé")).toBe("j'ai pour une télé");
    expect(queryText("j'ai 50 mille")).toBe("j'ai");
    expect(queryText("ventilateur 15 mil")).toBe("ventilateur");
    expect(queryText("un pagne, budget 15 mil francs")).toBe("un pagne, budget");
    expect(queryText("un sac de mil 25 kg")).toBe("un sac de mil 25 kg");
  });

  it("keeps what a product is found by: small numbers, sizes glued to their unit, models", () => {
    expect(queryText("Téléviseur Samsung 55 pouces Wi-Fi")).toBe("Téléviseur Samsung 55 pouces Wi-Fi");
    expect(queryText("iPhone 13 128Go")).toBe("iPhone 13 128Go");
    expect(queryText("groupe électrogène 2000W")).toBe("groupe électrogène 2000W");
    expect(queryText("huile 1,5 L  et riz 25 kg")).toBe("huile 1,5 L et riz 25 kg");
    expect(queryText("2 téléviseurs")).toBe("2 téléviseurs");
  });

  it("takes out amounts in millions, and what an amount spelled out leaves of it", () => {
    expect(queryText("moto à 1,5 million")).toBe("moto à");
    expect(queryText("frigo 2 millions")).toBe("frigo");
    expect(queryText("budget 1,5 million")).toBe("budget");
    expect(queryText("terrain 3 milliards")).toBe("terrain");
    expect(queryText("une télé cinquante mille francs")).toBe("une télé cinquante");
    expect(queryText("deux cent mille F CFA")).toBe("deux cent");
  });

  it("keeps a size spaced from its unit, a resolution and a model's number", () => {
    expect(queryText("Téléviseur 4K 55 pouces")).toBe("Téléviseur 4K 55 pouces");
    expect(queryText("groupe 2000 W")).toBe("groupe 2000 W");
    expect(queryText("climatiseur 12000 BTU")).toBe("climatiseur 12000 BTU");
    expect(queryText("batterie 10 000 mAh")).toBe("batterie 10 000 mAh");
    expect(queryText("disque 1000 Go")).toBe("disque 1000 Go");
    expect(queryText("Tecno RT-2000 noir")).toBe("Tecno RT-2000 noir");
    expect(queryText("modèle 2000-X")).toBe("modèle 2000-X");
  });

  it("takes out the mark a contact detail left", () => {
    expect(queryText("télé 43 pouces, appelle [retiré] vite")).toBe("télé 43 pouces, appelle vite");
    expect(queryText("[retiré]")).toBe("");
  });

  it("answers nothing for words that were only an amount", () => {
    expect(queryText("150 000 F CFA")).toBe("");
    expect(queryText("   ")).toBe("");
  });
});

describe("queryKey", () => {
  it("is one account's, one session's, one model's and one text's", () => {
    const model = modelFor("embedding");
    const key = queryKey({ userId: "usr_a", sessionId: "ses_a" }, model, "frigo");
    expect(key).toHaveLength(32);
    expect(queryKey({ userId: "usr_a", sessionId: "ses_a" }, model, "frigo").equals(key)).toBe(true);
    expect(queryKey({ userId: "usr_b", sessionId: "ses_a" }, model, "frigo").equals(key)).toBe(false);
    expect(queryKey({ userId: "usr_a", sessionId: "ses_b" }, model, "frigo").equals(key)).toBe(false);
    expect(queryKey({ userId: "usr_a", sessionId: "ses_a" }, { ...model, model: "@cf/x/y" }, "frigo").equals(key)).toBe(
      false,
    );
    expect(queryKey({ userId: "usr_a", sessionId: "ses_a" }, model, "frigos").equals(key)).toBe(false);
    // Fields are framed by their length: moving a character from one to the next changes the key.
    expect(queryKey({ userId: "usr_a", sessionId: "s" }, model, "es_afrigo").equals(key)).toBe(false);
  });
});
