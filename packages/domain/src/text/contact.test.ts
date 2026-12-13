import { describe, expect, it } from "vitest";
import { holdsContactAddress, holdsContactDetails } from "./contact.ts";

describe("contact details in text a buyer writes (T14, T68)", () => {
  it("finds a phone number, as holdsPhoneNumber does; an address alone never does", () => {
    for (const text of ["Appelez-moi au 70 12 34 56", "+226 70.12.34.56", "７０１２３４５６"]) {
      expect(holdsContactDetails(text), text).toBe(true);
      expect(holdsContactAddress(text), text).toBe(false);
    }
  });

  it("finds an email address however it's written", () => {
    for (const text of [
      "awa@example.com",
      "Écris à awa.traore@exemple.bf",
      "awa @ example.com",
      "awa(at)example.com",
      "awa [at] example.com",
      "awa arobase example.com",
      "AWA@EXAMPLE.COM",
      "awa＠example．com",
      "awa@exam​ple.com",
    ]) {
      expect(holdsContactDetails(text), text).toBe(true);
      expect(holdsContactAddress(text), text).toBe(true);
    }
  });

  it("finds a messaging link, with or without its scheme", () => {
    for (const text of [
      "wa.me/22670123456",
      "https://wa.me/message/ABC",
      "Écris sur WA.ME/awa",
      "chat.whatsapp.com/AbCdEf",
      "https://api.whatsapp.com/send?phone=x",
      "whatsapp.com/awa",
      "t.me/awa_boutique",
      "telegram.me/awa",
      "m.me/awa.traore",
      "messenger.com/t/awa",
      "signal.me/#p/x",
      "signal.group/#x",
      "viber.me/awa",
      "invite.viber.com/?g=x",
      "w​a.me/awa",
      "wa.link/abc123",
      "ig.me/m/awa",
      "instagram.com/awa_boutique",
      "https://www.instagram.com/awa",
      "facebook.com/awa.boutique",
      "https://m.facebook.com/awa",
      "fb.me/awa",
    ]) {
      expect(holdsContactDetails(text), text).toBe(true);
      expect(holdsContactAddress(text), text).toBe(true);
    }
  });

  it("leaves product names and ordinary descriptions alone", () => {
    for (const text of [
      "Ventilateur sur pied",
      "Télévision Hisense 43 pouces",
      "Samsung Galaxy A15 128 Go",
      "Climatiseur 12000 BTU",
      "Réfrigérateur 2 portes, 350 L",
      "Moto Haojue 125 cm³",
      "Riz parfumé, sac de 25 kg",
      "Écran 3840x2160",
      "Hawa.me", // "a.me" inside a word: not a link
      "set.me",
      "Lait en poudre Nido 400 g",
      "Le modèle de chez Awa, en vitrine",
      "vu @ Zogona. Noir", // a place after "@", then a sentence
      "Chez Awa (at) Gounghin. Bon prix",
      "Taille S/M.ME", // "m.me" without a path
      "Ultra-t.me",
      "Vu sur Facebook.com", // a host without a path
      "",
    ]) {
      expect(holdsContactDetails(text), text).toBe(false);
    }
  });

  it("leaves sizes, compatibility lists and barcodes to the app's warning, not to a refusal (FQ80)", () => {
    for (const text of [
      "Pointures 39 40 41 42",
      "Coque pour iPhone 12, 13, 14, 15",
      "Écran 1920×1080",
      "Table 200 × 160 × 75",
      "Modèle 2023/2024",
      "Entre 15 000 - 20 000 F",
      "6111234567890",
    ]) {
      expect(holdsContactDetails(text), text).toBe(true);
      expect(holdsContactAddress(text), text).toBe(false);
    }
  });

  it("reads a long text once, whatever it holds", () => {
    const started = performance.now();
    for (const text of ["a.".repeat(20_000), `a@${"a.".repeat(20_000)}1`, "@ ".repeat(20_000)]) {
      expect(holdsContactAddress(text)).toBe(false);
    }
    expect(performance.now() - started).toBeLessThan(500);
  });
});
