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
      "",
    ]) {
      expect(holdsPhoneNumber(text), text).toBe(false);
    }
  });

  it("counts eight digits: seven aren't a number", () => {
    expect(holdsPhoneNumber("70 12 34 5")).toBe(false);
    expect(holdsPhoneNumber("70 12 34 56")).toBe(true);
  });
});
