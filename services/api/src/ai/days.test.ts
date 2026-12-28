import { describe, expect, it } from "vitest";
import { collectedIn, daysIn, endsFrom, timeIn } from "./days.ts";

const at = (text: string): bigint => BigInt(Date.parse(text)) * 1_000n;
/** Wednesday 2 December 2026, 8:40. */
const NOW = at("2026-12-02T08:40:00Z");
const ends = (words: string, now = NOW) => daysIn(words, { now, from: endsFrom(words, now) });

describe("a day said (T1, T67)", () => {
  it.each([
    ["vendredi à 18 h", ["2026-12-04"]],
    ["ça finit demain soir", ["2026-12-03"]],
    ["après-demain", ["2026-12-04"]],
    ["apres demain à 12h", ["2026-12-04"]],
    ["dans 5 jours", ["2026-12-07"]],
    ["dans cinq jours", ["2026-12-07"]],
    ["dans deux semaines", ["2026-12-16"]],
    ["dans 48 heures", ["2026-12-04"]],
    ["le 4 décembre à 18 h", ["2026-12-04"]],
    ["le 1er janvier", ["2027-01-01"]],
    ["4 janv", ["2027-01-04"]],
    ["le 4/01", ["2027-01-04"]],
    ["04/01/2027", ["2027-01-04"]],
    ["le 10/12/26", ["2026-12-10"]],
    ["dans une semaine", ["2026-12-09"]],
    ["dans 2 jours et 5 heures", ["2026-12-04"]],
    ["le 10", ["2026-12-10"]],
    ["le 1", ["2027-01-01"]],
    ["vendredi 11 décembre", ["2026-12-11"]],
    ["vendredi 11", ["2026-12-11"]],
    ["samedi 12:00", ["2026-12-05"]],
    ["lundi 14 h 30", ["2026-12-07"]],
    ["vendredi 18 h30", ["2026-12-04"]],
    ["lundi prochain", ["2026-12-07"]],
    ["mercredi prochain à 18 h", ["2026-12-09"]],
    ["vendredi de la semaine prochaine", ["2026-12-11"]],
    ["Mercredi", ["2026-12-09"]],
    ["mercredi à 18 h", ["2026-12-02"]],
    ["mercredi à 8 h", ["2026-12-09"]],
    ["ce soir à 20 h", ["2026-12-02"]],
    ["le 29 février 2028", ["2028-02-29"]],
  ])("« %s »", (words, days) => {
    expect(ends(words)).toEqual(days);
  });

  it.each([
    "la semaine prochaine",
    "la semaine prochaine, vendredi",
    "vendredi prochain",
    "vendredi 5 décembre",
    "vendredi 5",
    "le 5 du mois prochain",
    "lundi en huit",
    "vendredi en quinze",
    "le 4-01",
    "dans 10 à 15 jours",
    "pas avant vendredi",
    "chaque samedi",
    "2e vendredi de décembre",
    "dans 3 jours ouvrables",
    "bientôt",
    "à la fin du mois",
    "le 31 février",
    "le 45",
    "dans 5 heures",
    "18 h",
    "à partir de 10 acheteurs",
    "le 10 mille",
    "20 pièces",
  ])("« %s » names none", (words) => {
    expect(ends(words)).toEqual([]);
  });

  it("the last of a month that has fewer days is the next month's that has it", () => {
    expect(ends("le 31", at("2027-01-31T10:00:00Z"))).toEqual(["2027-03-31"]);
    expect(ends("le 30", at("2027-01-30T10:00:00Z"))).toEqual(["2027-03-30"]);
  });

  it("to collect, a day comes after the end, and each after the one before it", () => {
    const collects = (words: string, end?: string | null) => collectedIn(words, end, NOW);
    expect(collects("samedi", "2026-12-04")).toEqual(["2026-12-05"]);
    expect(collects("le lendemain", "2026-12-04")).toEqual(["2026-12-05"]);
    expect(collects("samedi et le lendemain", "2026-12-04")).toEqual(["2026-12-05", "2026-12-06"]);
    expect(collects("de lundi à samedi", "2026-12-04")).toEqual(["2026-12-07", "2026-12-12"]);
    expect(collects("du samedi au lundi", "2026-12-11")).toEqual(["2026-12-12", "2026-12-14"]);
    expect(collects("du 5 au 8", "2026-12-04")).toEqual(["2026-12-05", "2026-12-08"]);
    expect(collects("5 au 11 décembre", "2026-12-04")).toEqual(["2026-12-05", "2026-12-11"]);
    expect(collects("du 28 au 3", "2026-12-24")).toEqual(["2026-12-28", "2027-01-03"]);
    // A month said once is the last day's: the first is the one that leads to it.
    expect(collects("du 8 au 12 mars", "2026-12-04")).toEqual(["2027-03-08", "2027-03-12"]);
    expect(collects("du 28 au 3 janvier", "2026-12-04")).toEqual(["2026-12-28", "2027-01-03"]);
    expect(collects("du 31 au 2 mars", "2026-12-04")).toEqual(["2027-01-31", "2027-03-02"]);
    expect(collects("samedi")).toEqual(["2026-12-05"]);
  });

  it.each<readonly [string, string | null | undefined]>([
    ["du 1er au 5 décembre", "2026-12-03"],
    ["du 15 au 10", "2026-12-04"],
    // Before the end, or on its day: the month after, or the week after, is what nobody said.
    ["du 8 au 12", "2026-12-10"],
    ["le 8 décembre", "2026-12-10"],
    ["vendredi", "2026-12-04"],
    // After an end that nobody said, or that isn't sure.
    ["le lendemain", undefined],
    ["le lendemain", null],
    ["samedi", null],
    ["le 8", null],
  ])("to collect, « %s » of a plan that ends on %s is none", (words, end) => {
    expect(collectedIn(words, end, NOW)).toEqual([]);
  });
});

describe("an hour said", () => {
  it.each([
    ["vendredi à 18 h", "18:00"],
    ["18h30", "18:30"],
    ["à 18 heures", "18:00"],
    ["6 heures du soir", "18:00"],
    ["8 h du matin", "08:00"],
    ["2 h de l’après-midi", "14:00"],
    ["demain midi", "12:00"],
    ["dix-huit heures", "18:00"],
    ["vendredi à 18:00", "18:00"],
    ["ce soir à 8 h", "20:00"],
    ["samedi soir à 8h", "20:00"],
  ])("« %s »", (words, time) => {
    expect(timeIn(words)).toBe(time);
  });

  it.each([
    "vendredi",
    "vendredi minuit",
    "dans 48 heures",
    "dans 5h",
    "pendant 12 heures",
    "18 h et demie",
    "19 h moins le quart",
    "ce soir à 2 h",
    "samedi soir à 12 h",
    "dans 2 jours et 5 heures",
    "de 8 h à 18 h",
    "25 h",
    "18 pièces",
    "128 h",
    "18 hommes",
  ])("« %s » says none", (words) => {
    expect(timeIn(words)).toBeNull();
  });
});
