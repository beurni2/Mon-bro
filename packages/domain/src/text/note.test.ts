import { describe, expect, it } from "vitest";
import { tidyNote } from "./note.ts";

describe("tidyNote", () => {
  it("keeps what's written, its accents, its lines and its emoji", () => {
    for (const text of [
      "Neuf, dans son carton. Garantie du vendeur.",
      "Livré avec :\n- la télécommande\n- 2 piles",
      "Parfait pour l’été ☀️ 👍🏾 🇧🇫",
      "Mooré : a yaa sõma ; ɛ̃ ɩ̃",
      "15 000 F",
    ]) {
      expect(tidyNote(text)).toBe(text.normalize("NFC"));
    }
  });

  it("takes out what shows nothing, what turns the reading and what's drawn blank", () => {
    expect(tidyNote("ne\u200Buf\u0000 et \u202Epropre\u202C\u2066!\u2069")).toBe("neuf et propre!");
    expect(tidyNote("👨\u200D👩\u200D👧")).toBe("👨👩👧");
    for (const blank of ["\u200B\u200D\u2060", "\u3164\uFFA0\u2800", "\u0000\u0007", " \n\t \r\n ", "\uD800"]) {
      expect(tidyNote(blank)).toBe("");
    }
  });

  it("makes several empty lines one, whatever the system that wrote them", () => {
    expect(tidyNote("a\r\n\r\n\r\n\r\nb")).toBe("a\n\nb");
    expect(tidyNote("a \n \t\n\u2028\u2029b\u000Bc")).toBe("a\n\nb\nc");
    expect(tidyNote(`haut${"\n".repeat(290)}bas`)).toBe("haut\n\nbas");
    // An unseen character between the breaks changes nothing.
    expect(tidyNote("a\n\u200B\n\u200B\n\u200B\nb")).toBe("a\n\nb");
  });

  it("leaves two marks on a letter, no more", () => {
    expect(tidyNote(`z${"\u0335\u0321".repeat(40)}!`)).toMatch(/^z\p{M}{2}!$/u);
    expect(tidyNote("ɛ\u0303\u0300")).toBe("ɛ\u0303\u0300");
  });

  it("changes nothing the second time", () => {
    for (const text of ["a\n\n\n\u200B\n\nb", `e\u0301${"\u0300".repeat(9)}`, "\u202Efin \r\n\r\n\r\n."]) {
      expect(tidyNote(tidyNote(text))).toBe(tidyNote(text));
    }
  });
});
