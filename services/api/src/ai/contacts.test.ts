import { REMOVED } from "@monbro/domain/text";
import { describe, expect, it } from "vitest";
import { withoutContacts } from "./contacts.ts";

describe("a shop's words without contact details (T68)", () => {
  it.each([
    "30 pièces, 15 000, 12 000 à partir de 10",
    "acompte 3 000, 15 000 au début. 1.500.000 / 20 000",
    "150 000, 10 acheteurs minimum",
    "de 10 à 19 : 120 000, puis 100 000",
    "finit le 04/01/2027, 15 000 F",
  ])("« %s » stays whole", (words) => {
    expect(withoutContacts(words)).toBe(words);
  });

  // Every way a number is written here, alone, before or after sums, and with signs inside.
  it.each([
    ...["70123456", "70 12 34 56", "70.12.34.50", "70-12-34-50", "7012 3450", "70 123 450", "70.123.450", "70-123-450"],
    ...["70, 123 450", "70/123 450", "70/123.450", "70–123 450", "70  123 450", "70\n123 450", "70 12 , 35 000"],
    ...["70-12-2034", "70.12.2034", "70/12/2034", "25 70/12/2034", "701 230 50", "701 230, 50", "226 065, 455-40"],
    ...["+226 70 12 34 50", "+226 70 123 450", "00226 70 12 34 50", "226 70 123 450", "+226 70-12-2034"],
    "7\u200b0 12 34 50",
  ])("« %s » goes", (phone) => {
    for (const words of [phone, `12 000 F, appelez le ${phone}`, `${phone} pour 12 000 F, 15 000 F`]) {
      const read = withoutContacts(words);
      expect(read).toContain(REMOVED);
      expect(read.replaceAll(/1[25] 000/gu, "").replaceAll(/\D/gu, "")).toBe("");
    }
  });
});
