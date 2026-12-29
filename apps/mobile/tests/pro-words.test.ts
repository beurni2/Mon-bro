// Espace Pro's words for the contract's codes (src/pro/words.ts): the roles in words that assume no
// gender (FQ36), the capabilities in F32's order, the Plans d'offre kept apart from the
// verification (spec §18, FQ34), and the hours as one line in FQ29's time words.
import { tp } from "../src/copy/index.ts";
import {
  CAPABILITIES,
  capabilityWords,
  mayManageStaff,
  memberName,
  notGrantedWords,
  hasCapability,
  hoursLine,
  oneLine,
  parseClosing,
  parseOpening,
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

test("handoff 2's D5: confirming pickups reads as F20's three lines, granted or not", () => {
  const pickups = [
    "Vérifier les codes de retrait",
    "Confirmer la remise des produits",
    "Enregistrer les paiements au comptoir",
  ];
  expect(capabilityWords(["confirm_pickups"])).toEqual(pickups);
  // F44's "Droits non accordés": every capability of the contract the grant doesn't give, in the same words.
  expect(notGrantedWords(["answer_requests", "confirm_prices"])).toEqual([
    tp("capabilities.adjust_stock"),
    tp("capabilities.publish_offers"),
    ...pickups,
    tp("capabilities.view_settlements"),
    tp("capabilities.manage_branches"),
    tp("capabilities.manage_staff"),
  ]);
  expect(notGrantedWords([...CAPABILITIES])).toEqual([]);
});

test("a member is named by their name once they have one, else by their number's last two digits, never broken over two lines", () => {
  expect(memberName({ display_name: "Awa", phone_suffix: "27" })).toEqual({ text: "Awa", spoken: "Awa" });
  expect(memberName({ display_name: "  ", phone_suffix: "27" })).toEqual({
    text: "+226\u00A0••\u00A0••\u00A0••\u00A027",
    spoken: "Numéro finissant par 27",
  });
  expect(memberName({ phone_suffix: "05" }).text).toBe("+226\u00A0••\u00A0••\u00A0••\u00A005");
});

test("only manage_staff opens the team", () => {
  expect(mayManageStaff({ capabilities: ["manage_staff"] })).toBe(true);
  expect(mayManageStaff({ capabilities: ["manage_branches", "adjust_stock"] })).toBe(false);
  expect(mayManageStaff(null)).toBe(false);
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

test("a closing at midnight, however it's typed, is the day's last minute; any other is read as a time", () => {
  for (const typed of ["minuit", " Minuit ", "0", "0 h", "0h00", "00:00", "24", "24 h", "24h00", "24:00", `24${nb}h`])
    expect(parseClosing(typed)).toBe("23:59");
  for (const [typed, read] of [
    ["18 h", "18:00"],
    ["23:59", "23:59"],
    ["0 h 30", "00:30"],
    ["1 h", "01:00"],
  ] as const)
    expect(parseClosing(typed)).toBe(read);
  for (const typed of ["", "24 h 30", "25", "minuit et demi", "midi"]) expect(parseClosing(typed)).toBeNull();
  // As an opening, midnight is the day's start.
  for (const typed of ["minuit", "0 h", "00:00"]) expect(parseOpening(typed)).toBe("00:00");
  expect(parseOpening("8 h")).toBe("08:00");
  expect(parseOpening("24 h")).toBeNull();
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

test("a catalog proposal's statuses each have their words, the two slice 2d adds included (handoff 3's F14; S02's list)", () => {
  // The api lane's slice 2d widens CatalogProposalStatus with needs_information and withdrawn
  // (docs/plans/stage-2-api.md section 3); src/pro/proposalWords.ts reads `proposals.status.<status>`.
  expect(tp("proposals.status.submitted")).toBe("En revue");
  expect(tp("proposals.status.needs_information")).toBe("Informations demandées");
  expect(tp("proposals.status.rejected")).toBe("Refusée");
  expect(tp("proposals.status.withdrawn")).toBe("Retirée");
});
