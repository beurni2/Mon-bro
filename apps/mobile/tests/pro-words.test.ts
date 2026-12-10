// Espace Pro's words for the contract's codes (src/pro/words.ts): the roles in words that assume no
// gender (FQ36), the capabilities in F32's order, the Plans d'offre kept apart from the
// verification (spec §18, FQ34), and the hours as one line in FQ29's time words.
import { tp } from "../src/copy/index.ts";
import {
  capabilityWords,
  hasCapability,
  hoursLine,
  oneLine,
  parseTime,
  periodsFor,
  plansBody,
  plansState,
  roleWord,
  rolesLine,
  timeWord,
} from "../src/pro/words.ts";

const nb = " ";

test("each role has its word (FQ36's default); a role the app doesn't know has none", () => {
  expect(roleWord("owner")).toBe("Propriétaire");
  expect(roleWord("manager")).toBe("Responsable");
  expect(roleWord("sales_clerk")).toBe("Vente");
  expect(roleWord("cashier")).toBe("Caisse");
  expect(roleWord("finance")).toBe("Finance");
  expect(roleWord("auditor")).toBeNull();
  // In the contract's order, whatever the answer's order; an unknown role is left out.
  expect(rolesLine(["cashier", "auditor", "manager"])).toBe("Responsable, Caisse");
});

test("the capabilities in F32's order, each in words; an unknown one is neither named nor granted", () => {
  expect(capabilityWords(["manage_branches", "answer_requests", "unknown", "confirm_prices"])).toEqual([
    tp("capabilities.answer_requests"),
    tp("capabilities.confirm_prices"),
    tp("capabilities.manage_branches"),
  ]);
  expect(hasCapability(["answer_requests"], "answer_requests")).toBe(true);
  expect(hasCapability(["answer_requests"], "adjust_stock")).toBe(false);
  expect(hasCapability(["unknown"], "unknown")).toBe(false);
});

test("the Plans d'offre's state is their own; a refused verification makes them not eligible whatever the eligibility says", () => {
  const eligibility = (status: "not_started" | "pending" | "eligible" | "suspended") => ({
    status,
    missing: [] as never[],
  });
  expect(plansState("approved", eligibility("pending"))).toBe("pending");
  expect(plansState("restricted", eligibility("suspended"))).toBe("suspended");
  expect(plansState("rejected", eligibility("eligible"))).toBe("ineligible");
  // Before the verification is decided, the card says it comes first (F25).
  expect(plansBody("needs_information", eligibility("not_started"))).toBe(tp("verification.plansBody.waiting"));
  expect(plansBody("draft", eligibility("not_started"))).toBe(tp("verification.plansBody.waiting"));
  expect(plansBody("submitted", eligibility("not_started"))).toBe(tp("verification.plansBody.not_started"));
  expect(plansBody("approved", eligibility("eligible"))).toBe(tp("verification.plansBody.eligible"));
});

test("a time as FQ29 writes it: the hour alone on the hour, else HH:MM", () => {
  expect(timeWord("08:00")).toBe(`8${nb}h`);
  expect(timeWord("18:00")).toBe(`18${nb}h`);
  expect(timeWord("08:30")).toBe("08:30");
  expect(timeWord("00:00")).toBe(`0${nb}h`);
});

test("what a person types for a time is read as HH:MM; anything else is refused", () => {
  for (const [typed, read] of [
    ["8", "08:00"],
    ["8 h", "08:00"],
    ["8h", "08:00"],
    ["8h30", "08:30"],
    ["8 h 30", "08:30"],
    ["08:30", "08:30"],
    ["8.30", "08:30"],
    [`18${nb}h`, "18:00"],
    [" 23:59 ", "23:59"],
  ] as const)
    expect(parseTime(typed)).toBe(read);
  for (const typed of ["", "h", "24", "8:60", "8:5", "huit", "8h30m", "-1", "8 30"])
    expect(parseTime(typed)).toBeNull();
});

test("the week in one line: consecutive days with the same periods run together, each run after the other", () => {
  expect(hoursLine([])).toBeNull();
  const weekdays = periodsFor(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], "08:00", "18:00");
  expect(hoursLine(weekdays)).toBe(`Lundi–samedi · 8${nb}h–18${nb}h`);
  const split = [
    ...periodsFor(["monday", "tuesday", "wednesday", "thursday", "friday"], "08:00", "18:00"),
    { day: "saturday", opens: "09:00", closes: "13:00" },
  ] as const;
  expect(hoursLine(split)).toBe(`Lundi–vendredi · 8${nb}h–18${nb}h${nb}; samedi · 9${nb}h–13${nb}h`);
  // A day apart from the run starts a new one, and the same hours again later make another run.
  expect(hoursLine(periodsFor(["monday", "wednesday"], "08:00", "18:00"))).toBe(
    `Lundi · 8${nb}h–18${nb}h${nb}; mercredi · 8${nb}h–18${nb}h`,
  );
});

test("a day with two periods lists them in the order of the day, as the contract's example has Friday", () => {
  const friday = [
    { day: "friday", opens: "15:00", closes: "19:00" },
    { day: "friday", opens: "08:00", closes: "12:30" },
  ] as const;
  expect(hoursLine(friday)).toBe(`Vendredi · 8${nb}h–12:30, 15${nb}h–19${nb}h`);
});

test("the editor's periods: one for each day chosen, in the week's order", () => {
  expect(periodsFor(["saturday", "monday"], "08:00", "12:00")).toEqual([
    { day: "monday", opens: "08:00", closes: "12:00" },
    { day: "saturday", opens: "08:00", closes: "12:00" },
  ]);
});

test("a public one-line text: controls and direction marks inside become a space, invisible characters at its ends go (the contract's displayText)", () => {
  const char = (code: number) => String.fromCharCode(code);
  expect(oneLine(`${char(0xad)} Maison Awa${char(0x200b)}${char(0x200e)} `)).toBe("Maison Awa");
  expect(oneLine(`Rue 7${char(9)}Gounghin`)).toBe("Rue 7 Gounghin");
  expect(oneLine(`Awa${char(0x202e)}Centre${char(0x2028)}`)).toBe("Awa Centre");
  expect(oneLine(`Café${char(0xa0)}du marché`)).toBe(`Café${char(0xa0)}du marché`);
  expect(oneLine(`${char(0x200b)}${char(0xfeff)}`)).toBe("");
});
