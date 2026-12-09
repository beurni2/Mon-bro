import { describe, expect, it } from "vitest";
import { holdsPhoneNumber } from "./phone.ts";

describe("a phone number in published text (T13)", () => {
  it("is found however it's written", () => {
    for (const text of [
      "70123456",
      "Appelez le 70 12 34 56",
      "+226 70.12.34.56",
      "00226-70-12-34-56",
      "(70) 12/34/56",
      "Maison Awa 70 12 34 56",
      "Tél_70_12_34_56",
      "７０１２３４５６",
      "Secteur 15, 70 12 34 56 78",
      "Boutique 70\u200b12\u200b34\u200b56",
      "70\u00ad12\u00ad34\u00ad56",
      "70\u206012\u200d34\u200c56",
      "7\ufe0f\u20e30\ufe0f\u20e31\ufe0f\u20e32\ufe0f\u20e33\ufe0f\u20e34\ufe0f\u20e35\ufe0f\u20e36\ufe0f\u20e3",
      "70\u201312\u201334\u201356",
      "70\u201012\u201134\u221256",
      "70\u00b712\u00b734\u00b756",
      "70 \u2022 12 \u2022 34 \u2022 56",
      "70,12,34,56",
      "70:12:34:56",
      "70+12+34+56",
      "70|12*34~56",
      "70'12'34'56",
      "\u277c\u24ff\u2776\u2777\u2778\u2779\u277a\u277b",
      "\u0667\u0660 \u0661\u0662 \u0663\u0664 \u0665\u0666",
      "70 12 \ud83d\udcde 34 56",
    ]) {
      expect(holdsPhoneNumber(text), text).toBe(true);
    }
  });

  it("leaves ordinary names, addresses and landmarks alone", () => {
    for (const text of [
      "Maison Awa",
      "Ouaga 2000",
      "Secteur 15, rue 12.34",
      "Avenue Kwame Nkrumah, porte 1234",
      "Lot 12 parcelle 34",
      "Face à la pharmacie du 1200 logements",
      "Boutique 7, 2e étage",
      "01 BP 1234 Ouagadougou 01",
      "Secteur 15, 1234 logements",
      "Ouvert 7j/7, de 8h à 20h",
      "Près du rond-point des Nations Unies, 2e voie",
      "",
    ]) {
      expect(holdsPhoneNumber(text), text).toBe(false);
    }
  });

  it("reads a full date or two years side by side as a number, so the shop writes them another way", () => {
    expect(holdsPhoneNumber("Ouvert depuis le 12/03/2024")).toBe(true);
    expect(holdsPhoneNumber("Saisons 2019, 2020")).toBe(true);
    expect(holdsPhoneNumber("Ouvert depuis mars 2024")).toBe(false);
  });

  it("counts eight digits: seven aren't a number", () => {
    expect(holdsPhoneNumber("70 12 34 5")).toBe(false);
    expect(holdsPhoneNumber("70 12 34 56")).toBe(true);
  });
});
