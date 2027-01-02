// What a Plan d'achat's card and page say (src/plans/buyingWords.ts), away from the screens: ux §09, §10; spec §7, §29.
import { labWanted } from "../fixtures/lab.ts";
import type { TheirWanted } from "../src/api/buyingPlans.ts";
import { answeredOf, wantedLineOf, wantedStage, wantedViewOf, zonesViewOf } from "../src/plans/buyingWords.ts";

const now = Date.parse(labWanted.now);
const end = Date.parse(labWanted.tv.endsAt);
const plain = (text: string | null | undefined) => text?.replace(/\s+/gu, " ") ?? null;
const places = (...names: string[]) => names.map((name) => ({ id: `zone_${name}`, name }));
const view = (more: Partial<TheirWanted> = {}, at = now) => wantedViewOf({ ...labWanted.tv, ...more }, at);

test("open until its last instant, closed from it on, whatever the copy says (T1)", () => {
  expect([end - 1, end, end + 1].map((at) => wantedStage(labWanted.tv, at))).toEqual(["open", "closed", "closed"]);
  expect(wantedLineOf(labWanted.tv, end)).toBeNull();
  expect(wantedLineOf(labWanted.tv, end, "member")?.held).toBe("Plan fermé");
  expect(view({}, end).until).toBeNull();
});

test("what it must be: its state, then what its title doesn't already say", () => {
  expect(plain(view().terms)).toBe("Neuf · Wi-Fi");
  expect(view({ condition: "either", details: [] }).terms).toBe("Neuf ou d’occasion");
  expect(view({ condition: "used", details: [] }).terms).toBe("D’occasion");
  const size = (bound?: "at_least" | "at_most") =>
    plain(view({ details: [{ label: "Mémoire", display: "8 Go", ...(bound ? { bound } : {}) }] }).terms);
  expect([size("at_least"), size("at_most")]).toEqual([
    expect.stringMatching(/au moins 8 Go/iu) as string,
    expect.stringMatching(/au plus 8 Go/iu) as string,
  ]);
  expect(size()).not.toMatch(/au /u);
});

test("people and answers are counted in words that agree, and zero is a sentence", () => {
  const said = (interested: number, proposals: number) => {
    const line = wantedLineOf({ ...labWanted.tv, interested, proposals }, now);
    return [line?.interested, line?.proposals];
  };
  expect(said(1, 0)).toEqual(["1 acheteur intéressé", "Aucune proposition de boutique pour le moment"]);
  expect(said(2, 1)).toEqual(["2 acheteurs intéressés", "1 proposition de boutique"]);
  expect(said(46, 3)).toEqual(["46 acheteurs intéressés", "3 propositions de boutiques"]);
});

test("its creator by first name, or « un acheteur » once the name isn't shown any more", () => {
  expect([view().by, view({ creator: null }).by]).toEqual(["Plan lancé par Ben", "Plan lancé par un acheteur"]);
});

test("its zones, each named by ear; once in it, the reader's own and never the plan's in their place (T18)", () => {
  expect(plain(view().zones?.text)).toBe("Retrait à Gounghin, Pissy, Patte d’Oie et Ouaga 2000");
  expect(plain(wantedViewOf(labWanted.joined, now).zones?.text)).toBe("Tes zones pour ce plan : Gounghin et Pissy");
  expect(view({ zones: [] }).zones).toBeNull();
  const six = view({ zones: places("Gounghin", "Pissy", "Patte d’Oie", "Ouaga 2000", "Tampouy", "Karpala") }).zones;
  expect(plain(six?.text)).toBe("Retrait à Gounghin, Pissy, Patte d’Oie et 3 autres zones");
  expect(plain(six?.spoken)).toBe("Retrait à Gounghin, Pissy, Patte d’Oie, Ouaga 2000, Tampouy, Karpala");
  // None of theirs is open any more: the plan's others aren't said as theirs to collect in.
  expect(wantedViewOf({ ...labWanted.joined, myZones: [] }, now).zones).toBeNull();
});

test("its last day is the day before an end at midnight, and by ear the whole instant (T4, T48)", () => {
  expect(plain(view({ endsAt: "2026-12-31T00:00:00Z" }).until?.text)).toBe("Jusqu’au 30 décembre");
  expect(plain(view().until?.spoken)).toBe("Jusqu’au jeudi 31 décembre 2026 à 09:20");
});

test("the offers in two parts for who's in it, in one for anyone else, in the order the shops answered (T73)", () => {
  const parts = (plan: TheirWanted) =>
    wantedViewOf(plan, now).parts.map(({ id, offers }) => [id, offers.map((one) => one.shop)]);
  const [awa, wend, issa] = ["Maison Awa · Gounghin", "Wend Électronique · Pissy", "Boutique Issa · Ouaga 2000"];
  expect(parts(labWanted.tv)).toEqual([["all", [awa, wend, issa]]]);
  expect(parts(labWanted.joined)).toEqual([
    ["in", [awa, wend]],
    ["out", [issa]],
  ]);
});

test("« Tu participes » on the partner's word alone; one being paid is being checked (T34)", () => {
  const stands = wantedViewOf(labWanted.joined, now).parts.flatMap(({ offers }) => offers.map((one) => one.stands));
  expect(stands).toEqual(["Tu participes", null, null]);
  const [first] = labWanted.joined.offers;
  const paying = { ...labWanted.joined, offers: first ? [{ ...first, place: "checking" as const }] : [] };
  const said = wantedViewOf(paying, now).parts[0]?.offers[0];
  expect(said?.stands).toBe("Paiement en vérification");
  expect(said?.spoken).not.toContain("Tu participes");
});

test("an offer whose end has passed leaves the page, and the count with it", () => {
  const after = Date.parse("2026-12-05T18:00:00Z");
  const { parts } = view({}, after);
  expect(parts.map(({ title, offers }) => [title, offers.length])).toEqual([["1 proposition de boutique", 1]]);
});

test("closed: nobody joins, and how many of its offers go on (P06)", () => {
  const body = (count: number) =>
    view({ state: "closed", takesMembers: false, offers: labWanted.tv.offers.slice(0, count) }).status?.body;
  expect([0, 1, 3].map(body)).toEqual([
    "On ne peut plus le rejoindre.",
    "On ne peut plus le rejoindre. Une offre de boutique reste ouverte.",
    "On ne peut plus le rejoindre. Les offres des boutiques restent ouvertes.",
  ]);
  const [one, two, three] = labWanted.tv.offers;
  const full = three && { ...three, plan: { ...three.plan, full: true } };
  expect(
    view({ state: "closed", takesMembers: false, offers: [one, two, full].flatMap((x) => x ?? []) }).status?.body,
  ).toMatch(/restent? ouvertes?\./u);
});

test("one that takes nobody says it to who isn't in it alone, and never why (T9)", () => {
  expect(view({ takesMembers: false }).status).toEqual({
    icon: "info",
    title: "On ne peut pas rejoindre ce plan pour le moment.",
    body: null,
  });
  expect(wantedViewOf({ ...labWanted.joined, takesMembers: false }, now).status).toBeNull();
});

test("one that has ended with no offer left says nothing of offers: nobody waits for one", () => {
  const over = { state: "closed" as const, takesMembers: false, offers: [], proposals: 0 };
  expect(view(over).parts).toEqual([]);
  expect(wantedLineOf({ ...labWanted.tv, ...over }, now, "member")?.proposals).toBeNull();
  const far = labWanted.joined.offers.filter(({ inZones }) => !inZones);
  const parts = (state: "open" | "closed") =>
    wantedViewOf({ ...labWanted.joined, state, offers: far }, now).parts.map(({ id, none }) => [id, none]);
  expect(parts("open")).toEqual([
    ["in", true],
    ["out", false],
  ]);
  expect(parts("closed")).toEqual([["out", false]]);
  expect(view({ offers: [], proposals: 0 }).parts.map(({ title }) => title)).toEqual([
    "Aucune proposition de boutique pour le moment",
  ]);
});

test("the zones to choose: to join while anyone may, to change once in it; neither for its creator, nor once removed", () => {
  const choose = (plan: TheirWanted, at = now) => zonesViewOf(plan, at, 1, places("Tampouy"));
  expect(choose(labWanted.tv)?.noneOfTheirs).toMatch(/Aucune de tes zones/u);
  expect(choose(labWanted.tv, end)).toBeNull();
  expect(choose({ ...labWanted.tv, takesMembers: false })).toBeNull();
  expect(choose(labWanted.joined, end)?.label).toBe("Enregistrer ces zones");
  expect(choose({ ...labWanted.joined, zones: [] })).toBeNull();
  expect(choose(labWanted.joined)?.noneOfTheirs).toBeNull();
  expect([choose(labWanted.mine), choose(labWanted.removed)]).toEqual([null, null]);
});

test("a shop's answer: the last one, past what they've seen of that plan (T1)", () => {
  const one = (id: string, answeredAt: string | null) => ({
    plan: { ...labWanted.tv, id },
    role: "member" as const,
    answeredAt,
  });
  const mine = [one("pa_a", "2026-12-04T08:00:00Z"), one("pa_b", "2026-12-04T09:00:00Z"), one("pa_c", null)];
  expect(answeredOf(mine, {})?.id).toBe("pa_b");
  expect(answeredOf(mine, { pa_b: "2026-12-04T09:00:00.000Z" })?.id).toBe("pa_a");
  expect(answeredOf(mine, { pa_b: "2026-12-04T08:59:59Z" })?.id).toBe("pa_b");
  expect(answeredOf(mine, { pa_a: "2026-12-04T10:00:00Z", pa_b: "2026-12-04T10:00:00Z" })).toBeNull();
});
