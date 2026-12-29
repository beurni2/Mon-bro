import { describe, expect, it } from "vitest";
import { holdsContactAddress, holdsContactDetails, holdsLink, REMOVED, withoutContactDetails } from "./contact.ts";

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

describe("the words a model may read (T68)", () => {
  it("takes out each phone number, email address and messaging link, and nothing else", () => {
    const cases: [string, string][] = [
      ["télé 43 pouces, appelle 70 12 34 56 vite", `télé 43 pouces, appelle ${REMOVED} vite`],
      ["+226 70.12.34.56", `+${REMOVED}`],
      ["écris à awa.traore@exemple.bf merci", `écris à ${REMOVED} merci`],
      ["awa arobase example.com", REMOVED],
      ["sur wa.me/22670123456 ou t.me/awa_boutique.", `sur ${REMOVED} ou ${REMOVED}`],
      ["７０１２３４５６", REMOVED],
      ["né le 12/03/2024 à Ouaga", `né le ${REMOVED} à Ouaga`],
    ];
    for (const [text, kept] of cases) {
      expect(withoutContactDetails(text), text).toBe(kept);
      expect(holdsContactDetails(withoutContactDetails(text)), text).toBe(false);
    }
  });

  it("keeps sizes, amounts and words, read as NFKC with what shows nothing dropped", () => {
    for (const text of ["télé 43 pouces wifi, 185 000 maximum", "frigo 250 L, 2 portes", "Ouaga 2000, secteur 15"]) {
      expect(withoutContactDetails(text), text).toBe(text);
    }
    expect(withoutContactDetails("frigo\u200b 250 L")).toBe("frigo 250 L");
    expect(withoutContactDetails("ｔｅｌｅ")).toBe("tele");
  });

  it("leaves nothing holdsContactDetails would find, whatever the text", () => {
    const pieces = ["70", " ", "12", ".", "a", "@", "x.bf", "wa.me/", "b", "-", "3", "4", "56", "７", "\u200b", ", "];
    let seed = 7;
    for (let n = 0; n < 2000; n += 1) {
      let text = "";
      for (let k = 0; k < 12; k += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        text += pieces[seed % pieces.length] ?? "";
      }
      const cleaned = withoutContactDetails(text);
      expect(holdsContactDetails(cleaned), JSON.stringify(text)).toBe(false);
      // Cleaning again changes nothing: the API cleans before the catalog's search, and again in the context.
      expect(withoutContactDetails(cleaned), JSON.stringify(text)).toBe(cleaned);
    }
  });
});

describe("an address on the web, in a shop's own words on a product (ADR-092; FQ157)", () => {
  it("finds one with its scheme, with www., with a path, or by an ending no sentence begins with", () => {
    for (const text of [
      "https://www.awa-boutique.com/tv",
      "Voir http://awa.example",
      "www.tiktok.com/@awa",
      "WWW.Awa-Boutique.BF",
      "awa-boutique.com",
      "Va sur awa.shop, c’est moins cher",
      "boutique-awa.ci",
      "awa226.bf",
      "226awa.com, ouvert",
      "Écris à 70.awa.fr",
      "linktr.ee/awa",
      "@awa.com",
      "maps.app.goo.gl/AbC",
      "youtu.be/x1y2",
      "bit.ly/3abc",
      "awa.net/tv",
      "ａｗａ．com",
      "a\u200Bwa.c\u200Bom",
      "whatsapp://send?text=x",
      "wa.me/22670123456",
      "awa@example.com",
    ]) {
      expect(holdsLink(text), text).toBe(true);
    }
  });

  it("leaves a shop's own words alone, a missing space after a full stop too", () => {
    for (const text of [
      "Neuf, garanti 6 mois. Livré avec 2 piles.",
      "Très propre.Net et brillant",
      "Il marche bien.Ca se voit",
      "Bien.Ci-joint la photo",
      "Bon état.Ci dessous les tailles",
      "Garantie 6 mois.Ci après les couleurs",
      "Rideaux neufs.Store enrouleur",
      "Prix fixe.Me demander au comptoir",
      "Smart.TV 43 pouces",
      "Taille S/M.ME",
      "Sac de 2.5kg/carton de 12",
      "Écran 1.80/2.10",
      "Bleu/noir, 220V/50Hz",
      "Réf. AB.12/3",
      "15.000 F.CFA",
      "Prix 5000.fr",
      "15.000.fr le sac",
      "30.cm/40.cm",
      "Flacon 250.ml/bouteille",
      "Marque : L.G.",
    ]) {
      expect(holdsLink(text), text).toBe(false);
    }
  });
});
