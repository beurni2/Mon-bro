// Plans d'offre in a buyer's words (src/plans/planWords.ts; Stage 6, slice 2): what a line and a page say at an
// instant of the server's (T1), that a price below its first one has it crossed out (T28), that « Prix final »
// belongs to the result alone (T36, T37), and that every figure is the server's (T30, T39). As the founder's mockups of
// 29 December 2026 say it (ADR-086).
import { formatAmountShort } from "@monbro/domain/format";

import { labPlans } from "../fixtures/lab.ts";
import type { TheirPlan } from "../src/api/plans.ts";
import { tb } from "../src/copy/index.ts";
import {
  homePlanOf,
  endsOfPlan,
  pastOfPlan,
  myPlanOf,
  pickupDays,
  planLineOf,
  planNews,
  planTermsOf,
  planViewOf,
  priceSpoken,
  stageAt,
  type PlanView,
} from "../src/plans/planWords.ts";

const NOW = Date.parse(labPlans.now);
const AFTER = Date.parse(labPlans.after);
const { tele, teleReached, teleLower } = labPlans;
const TELE = Date.parse(tele.serverTime);
const plain = (text: string | undefined | null) => (text ?? "").replace(/\s+/gu, " ");
const every = (value: unknown): string =>
  typeof value === "string"
    ? `${value}\n`
    : value && typeof value === "object"
      ? Object.values(value).map(every).join("")
      : "";
const line = (plan: TheirPlan, now = NOW) => planLineOf(plan, now, plan.serverTime);

const STATES = {
  running: [labPlans.fan, NOW],
  full: [labPlans.full, NOW],
  suspended: [labPlans.suspended, NOW],
  scheduled: [labPlans.scheduled, NOW],
  ended: [labPlans.fan, AFTER],
  verifying: [labPlans.verifying, AFTER],
  successful: [labPlans.successful, Date.parse(labPlans.decided)],
  unsuccessful: [labPlans.unsuccessful, Date.parse(labPlans.decided)],
  cancelled: [labPlans.cancelled, AFTER],
} satisfies Record<string, [TheirPlan, number]>;

test.each(Object.entries(STATES))("%s is what the plan and the server's clock say (T1)", (stage, [plan, now]) => {
  expect(stageAt(plan, now, plan.serverTime)).toBe(stage);
});

/** What the page says first, and by ear when the plan becomes so (T37, T51; the words are the frames' and FQ137's). */
const SAID: Record<keyof typeof STATES, [title: string | null, body: string | null, news: string]> = {
  running: [null, null, "Ce plan prend de nouveaux acheteurs"],
  full: [
    "Toutes les places sont prises pour le moment",
    "Une place peut se libérer avant la fin.",
    "Toutes les places sont prises pour le moment. Une place peut se libérer avant la fin.",
  ],
  suspended: [
    "Ce plan ne prend pas de nouveaux acheteurs pour le moment",
    null,
    "Ce plan ne prend pas de nouveaux acheteurs pour le moment",
  ],
  scheduled: ["Ouvre le jeudi 3 décembre à 8 h", null, "Ouvre le jeudi 3 décembre 2026 à 8 h"],
  ended: ["Ce plan est terminé", null, "Ce plan est terminé"],
  verifying: [
    "Vérification des derniers paiements",
    "Plus personne ne peut participer. Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés.",
    "Vérification des derniers paiements. Plus personne ne peut participer. Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés.",
  ],
  successful: ["Ce plan est terminé", null, "Ce plan est terminé. Prix final, 10000 francs CFA"],
  unsuccessful: [
    "Minimum non atteint",
    "7 pièces réservées sur les 10 nécessaires. Le plan est terminé.",
    "Minimum non atteint. 7 pièces réservées sur les 10 nécessaires. Le plan est terminé.",
  ],
  cancelled: ["Ce Plan d’offre a été annulé", null, "Ce Plan d’offre a été annulé"],
};
test.each(Object.entries(STATES))("what the page of a plan says first: %s", (stage, [plan, now]) => {
  const view = planViewOf(plan, now);
  const [title, body, news] = SAID[stage as keyof typeof STATES];
  expect([view.status && plain(view.status.title), view.status?.body ? plain(view.status.body) : null]).toEqual([
    title,
    body,
  ]);
  expect(plain(planNews(view))).toBe(news);
  expect(view.simulated).toBe(true);
});

test("a plan takes nobody from its last instant on, whatever the phone's copy says (T1)", () => {
  const { fan, suspended, scheduled } = labPlans;
  const end = Date.parse(fan.closesAt);
  expect(stageAt(fan, end - 1, fan.serverTime)).toBe("running");
  for (const plan of [fan, suspended, scheduled, labPlans.full])
    expect(stageAt(plan, end, plan.serverTime)).toBe("ended");
  expect(line(fan, end - 1)).not.toBeNull();
  expect(line(fan, end)).toBeNull();
  // That one has opened is the server's to say: until it does, it takes nobody.
  expect(stageAt(scheduled, Date.parse(scheduled.opensAt), scheduled.serverTime)).toBe("scheduled");
});

test("« Vérification des derniers paiements » is said for the ten minutes it takes, not from an old copy", () => {
  const { verifying } = labPlans;
  const read = Date.parse(verifying.serverTime);
  expect(stageAt(verifying, read + 10 * 60_000 - 1, verifying.serverTime)).toBe("verifying");
  expect(stageAt(verifying, read + 10 * 60_000, verifying.serverTime)).toBe("ended");
});

test("a page reads again at each instant that changes what it says", () => {
  const { fan, scheduled, verifying, successful } = labPlans;
  expect(endsOfPlan(fan, fan.serverTime)).toEqual([fan.closesAt]);
  expect(endsOfPlan(scheduled, scheduled.serverTime)).toEqual([scheduled.opensAt, scheduled.closesAt]);
  expect(endsOfPlan(verifying, verifying.serverTime)).toEqual(["2026-12-04T18:14:00.000Z"]);
  expect(endsOfPlan(successful, successful.serverTime)).toEqual([]);
  expect(pastOfPlan(scheduled, scheduled.serverTime, NOW)).toBe(0);
  expect(pastOfPlan(scheduled, scheduled.serverTime, Date.parse(scheduled.opensAt))).toBe(1);
  expect(pastOfPlan(scheduled, scheduled.serverTime, Date.parse(scheduled.closesAt))).toBe(2);
});

test("a card: one price and how low it goes, who has paid, its last day, and nothing of the money paid now (ADR-086)", () => {
  const card = planLineOf(tele, TELE, tele.serverTime);
  expect(card?.shop).toBe("Debby Shop · Gounghin");
  expect([plain(card?.price.start?.text), plain(card?.price.amount.text), plain(card?.price.beside)]).toEqual([
    "",
    "14 000 F",
    "dès 3 pièces réservées",
  ]);
  expect(plain(card?.price.lower?.text)).toBe("12 500 F");
  expect([plain(card?.progress.count), card?.progress.what, card?.progress.share]).toEqual([
    "0 sur 10",
    "pièces réservées",
    0,
  ]);
  expect(card?.held).toBeNull();
  expect(plain(card?.when.text)).toBe("Fin le 1er janv.");
  // By ear, everything in full, the day with its year and its hour (T4).
  expect(plain(card?.spoken)).toBe(
    "Smart TV 43 pouces. Debby Shop · Gounghin. Prix dès 3 pièces réservées, 14000 francs CFA. Peut encore baisser à 12500 francs CFA. 0 pièce réservée sur 10. Fin le vendredi 1er janvier 2027 à 20 h",
  );
  expect(every(card)).not.toMatch(/acompte/iu);
  expect(plain(line(labPlans.full)?.held)).toBe("Complet pour le moment");
  expect(plain(line(labPlans.full)?.spoken)).toContain("Complet pour le moment. Fin le");
  expect(plain(line(labPlans.suspended)?.held)).toBe("Ce plan ne prend pas de nouveaux acheteurs pour le moment");
  expect(plain(line(labPlans.scheduled)?.when.text)).toBe("Ouvre le jeudi 3 décembre à 8 h");
});

test("a price that has gone down is said to be provisional, over its first one crossed out, with how low it can still go (T28; ADR-106)", () => {
  const card = planLineOf(teleLower, TELE, tele.serverTime);
  expect(
    [card?.price.start?.text, card?.price.amount.text, card?.price.beside, card?.price.lower?.text].map((one) =>
      plain(one),
    ),
  ).toEqual(["14 000 F", "13 000 F", "prix provisoire", "12 500 F"]);
  expect(plain(card?.spoken)).toContain(
    "Prix de départ, 14000 francs CFA. Prix provisoire, 13000 francs CFA. Peut encore baisser à 12500 francs CFA. 8 pièces",
  );
  // Enough have paid and the price is still the first: it's named so, and nothing is crossed out.
  const five = planLineOf(teleReached, TELE, tele.serverTime);
  expect([plain(five?.price.beside), plain(five?.price.lower?.text), five?.price.start]).toEqual([
    "prix de départ",
    "12 500 F",
    null,
  ]);
  // The lowest price, when an older server doesn't say it, isn't made up.
  expect(planLineOf({ ...tele, lowest: null }, TELE, tele.serverTime)?.price.lower).toBeNull();
});

test("the page before enough have paid: the highest price, what unlocks the plan, the steps from its minimum (T36)", () => {
  const view = planViewOf(tele, TELE);
  expect(plain(view.facts)).toBe("Neuf · garantie 6 mois");
  expect(view.shop).toBe("Debby Shop · Gounghin");
  expect([view.price?.start, view.price?.amount, view.price?.lower].map((one) => plain(one?.text))).toEqual([
    "",
    "14 000 F",
    "12 500 F",
  ]);
  expect([plain(view.price?.label), plain(view.price?.beside)]).toEqual([
    "Prix dès 3 pièces réservées",
    "dès 3 pièces réservées",
  ]);
  expect(
    [view.offer?.next?.text, view.offer?.reached].map((one) => (typeof one === "string" ? plain(one) : one)),
  ).toEqual(["Encore 3 pièces pour débloquer le plan.", false]);
  expect(view.tiers.map((one) => [one.pieces, plain(one.amount), one.current, one.best])).toEqual([
    ["3 à 6 pièces", "14 000 F", false, false],
    ["7 à 9 pièces", "13 000 F", false, false],
    ["10 pièces", "12 500 F", false, true],
  ]);
  expect(plain(view.tiers[0]?.spoken)).toBe("De 3 à 6 pièces, 14000 francs CFA");
  expect(plain(view.tiers[2]?.spoken)).toBe("10 pièces, 12500 francs CFA. Meilleur prix");
  expect(plain(view.offer?.upfront?.text)).toBe("Acompte : 2 500 F");
  expect([plain(view.offer?.ends.text), plain(view.offer?.pickup.text)]).toEqual([
    "Fin le 1er janv. à 20 h",
    "Retrait du 2 au 5 janv.",
  ]);
  // By ear, both days in full (T4).
  expect(plain(view.offer?.pickup.spoken)).toBe(
    "Retrait du samedi 2 janvier 2027 à 8 h au mardi 5 janvier 2027 à 18 h",
  );
  expect(view.offer?.back.map(plain)).toEqual(["Moins de 3 pièces réservées à la fin : ton acompte te revient."]);
  expect([view.join?.text, plain(view.join?.spoken)]).toEqual([
    "Je participe",
    "Je participe. Acompte : 2500 francs CFA",
  ]);
});

test("the page once enough have paid: « Minimum atteint », the price now, and what the next buyers bring", () => {
  const five = planViewOf(teleReached, TELE);
  expect([
    five.offer?.reached,
    five.price?.label,
    five.price?.beside,
    plain(five.price?.amount.text),
    plain(five.price?.lower?.text),
    five.price?.start,
  ]).toEqual([
    true,
    "Prix de départ",
    "prix de départ",
    "14 000 F",
    "12 500 F",
    // It's still the first price: no figure twice.
    null,
  ]);
  expect(plain(five.offer?.next?.text)).toBe("Encore 2 pièces pour passer à 13 000 F.");
  expect(five.tiers.map((one) => one.current)).toEqual([true, false, false]);
  expect(plain(five.tiers[0]?.spoken)).toBe("De 3 à 6 pièces, 14000 francs CFA. Prix actuel");
  const eight = planViewOf(teleLower, TELE);
  // It can still go lower.
  expect([eight.price?.start, eight.price?.amount, eight.price?.lower].map((one) => plain(one?.text))).toEqual([
    "14 000 F",
    "13 000 F",
    "12 500 F",
  ]);
  expect(five.tiers.map((one) => one.mark)).toEqual(["Prix actuel", null, "Meilleur prix"]);
  const all = planViewOf({ ...teleLower, confirmed: 10, price: 12_500, next: null }, TELE);
  expect(all.offer?.next?.text).toBe("Le meilleur prix est atteint.");
  // At its lowest, nothing says that it can go lower.
  expect([all.price?.lower, plain(all.price?.start?.text)]).toEqual([null, "14 000 F"]);
  // One short of the minimum, the plan isn't unlocked and no price is called the price now.
  const two = planViewOf({ ...tele, confirmed: 2 }, TELE);
  expect([plain(two.offer?.next?.text), two.offer?.reached, plain(two.price?.beside)]).toEqual([
    "Encore 1 pièce pour débloquer le plan.",
    false,
    "dès 3 pièces réservées",
  ]);
});

test("steps a server still starts at one buyer start at the fewest the plan needs", () => {
  const before = {
    ...tele,
    tiers: [
      { from: 1, to: 2, price: 15_000, current: true },
      { from: 3, to: 6, price: 14_000, current: false },
      { from: 7, to: 10, price: 13_000, current: false },
    ],
  };
  expect(planViewOf(before, TELE).tiers.map((one) => [one.pieces, one.current])).toEqual([
    ["3 à 6 pièces", false],
    ["7 à 10 pièces", false],
  ]);
  const across = planViewOf({ ...before, minimum: 5 }, TELE).tiers;
  expect(across[0]?.pieces).toBe("5 à 6 pièces");
  // Such a plan was always paid in full: its first price isn't what its fewest pieces bring, and no number is said.
  const card = (kind: "deposit" | "full") => {
    const { tiers, ...line } = { ...labPlans.rice, confirmed: 0, upfront: { ...labPlans.rice.upfront, kind } };
    expect(tiers.length).toBeGreaterThan(1);
    return planLineOf(line, NOW, labPlans.rice.serverTime)?.price;
  };
  expect([card("full")?.beside, card("full")?.label]).toEqual(["prix de départ", "Prix de départ"]);
  expect(plain(card("deposit")?.beside)).toBe("dès 30 pièces réservées");
  const conditions = planTermsOf({ ...before, maximum: 15_000, price: 15_000 }, TELE);
  expect(plain(conditions?.find((one) => one.id === "price")?.text)).toContain("14 000 F CFA, dès 3 pièces réservées.");
  // Nor is a number said when one buyer is enough.
  expect(planLineOf({ ...tele, minimum: 1 }, TELE, tele.serverTime)?.price.beside).toBe("prix de départ");
});

test("a lower price is promised only while the price may still fall, and « Encore … » while someone may join", () => {
  const says = (plan: TheirPlan, now: number) => {
    const { offer } = planViewOf(plan, now);
    return [plain(line(plan, now)?.price.lower?.text ?? ""), plain(offer?.next?.text ?? "")];
  };
  expect(says(labPlans.fan, NOW)).toEqual(["10 000 F", "Encore 3 pièces pour passer à 12 000 F."]);
  // Everyone who holds a place may still pay: the price can go lower, though nobody new can join.
  expect(says(...STATES.full)).toEqual(["10 000 F", ""]);
  expect(says(...STATES.scheduled)[1]).toBe("");
  expect(says(...STATES.suspended)).toEqual(["", ""]);
  expect(says(...STATES.verifying)).toEqual(["", ""]);
  // The best price, once reached, still is when the plan takes nobody.
  const best = { ...labPlans.fan, confirmed: 30, full: true, price: 10_000, next: null };
  expect(says(best, NOW)).toEqual(["", "Le meilleur prix est atteint."]);
});

test("a plan of one price has no steps, and no best price to reach", () => {
  const one = { ...tele, minimum: 10, tiers: [{ from: 10, to: 10, price: 14_000, current: true }], next: null };
  const view = planViewOf({ ...one, lowest: 14_000 }, TELE);
  const card = planLineOf({ ...one, lowest: 14_000 }, TELE, tele.serverTime);
  expect([view.tiers, card?.price.lower, plain(view.offer?.next?.text)]).toEqual([
    [],
    null,
    "Encore 10 pièces pour débloquer le plan.",
  ]);
  const all = planViewOf({ ...one, lowest: 14_000, confirmed: 10 }, TELE);
  expect([all.offer?.next, all.offer?.reached, all.price?.lower, all.price?.start]).toEqual([null, true, null, null]);
  expect([all.price?.label, all.price?.beside]).toEqual(["Le même prix pour tous", "le même prix pour tous"]);
});

test("on a card, a plan that ends at midnight ends on its last day; its page says the hour", () => {
  const midnight = { ...tele, closesAt: "2027-01-02T00:00:00Z" };
  expect(plain(line(midnight, TELE)?.when.text)).toBe("Fin le 1er janv.");
  expect(plain(planViewOf(midnight, TELE).offer?.ends.text)).toBe("Fin le 2 janv. à 0 h");
});

test("paid in full: what is paid now, and that the difference comes back", () => {
  const { offer } = planViewOf(labPlans.rice, NOW);
  expect(plain(offer?.upfront?.text)).toBe("À payer : 12 500 F");
  expect(offer?.back.map(plain)).toEqual([
    "Moins de 30 pièces réservées à la fin : ton argent te revient.",
    "Tu paies le prix de départ ; si le prix est plus bas à la fin, la différence te revient.",
  ]);
});

test("the days to collect: the month once, both when they differ, one day alone", () => {
  const days = (from: string, until: string, short?: boolean) => plain(pickupDays({ from, until }, short).text);
  expect(days("2027-01-02T08:00:00Z", "2027-01-05T18:00:00Z")).toBe("Retrait du 2 au 5 janv.");
  expect(days("2027-01-02T08:00:00Z", "2027-01-05T18:00:00Z", false)).toBe("Retrait du 2 au 5 janvier");
  expect(days("2026-12-30T08:00:00Z", "2027-01-05T18:00:00Z")).toBe("Retrait du 30 déc. au 5 janv.");
  expect(days("2027-03-02T08:00:00Z", "2027-03-02T18:00:00Z")).toBe("Retrait le 2 mars");
  // A shop that closes at midnight: its last day, not the next.
  expect(days("2027-01-02T08:00:00Z", "2027-01-06T00:00:00Z")).toBe("Retrait du 2 au 5 janv.");
});

test("Accueil's card says the price as the plan's page does, and how many pieces are reserved (ADR-106; T28)", () => {
  const at = (plan: TheirPlan, theirs = false, now = labPlans.now) => {
    const { price, progress, ...view } = homePlanOf(plan, Date.parse(now), now, theirs);
    const said = price && [price.start?.text, price.amount.text, price.beside, price.lower?.text].map(plain);
    return { ...view, said, count: progress.count };
  };
  expect(at(labPlans.several)).toMatchObject({
    stands: null,
    over: null,
    said: ["", "14 000 F", "prix de départ", "12 500 F"],
    count: "5 sur 10",
  });
  const lower = { ...labPlans.several, confirmed: 8, price: 13_000 };
  const theirs = at(lower, true);
  expect(theirs.said).toEqual(["14 000 F", "13 000 F", "prix provisoire", "12 500 F"]);
  expect(plain(theirs.spoken)).toMatch(
    /^Tu participes\..*\. Prix de départ, 14000 francs CFA\. Prix provisoire, 13000 francs CFA\. Peut encore baisser à 12500 francs CFA\. 8 pièces réservées sur 10$/u,
  );
  // Until enough are reserved, a plan with a minimum names its price by them; a stopped one promises nothing lower.
  expect(at(labPlans.tele).said?.[2]).toBe("dès 3 pièces réservées");
  expect(at({ ...lower, suspended: true }).said?.[3]).toBe("");
  // Once its end has passed no price is said, whatever the phone's copy holds (T1).
  expect(at(lower, true, lower.closesAt)).toMatchObject({ said: null, count: "8 sur 10", over: "Ce plan est terminé" });
});

test("a plan they take part in says where they stand, never its price (B15)", () => {
  const mine = (state: "confirmed" | "paying", checking: boolean) =>
    myPlanOf({ plan: labPlans.joined, place: { state, checking } }, NOW, labPlans.now);
  expect(mine("confirmed", false).stands).toBe("Tu participes");
  expect(mine("paying", true).stands).toBe("Paiement en vérification");
  expect(plain(mine("confirmed", false).progress.count)).toBe("18 sur 30");
  expect(every(mine("confirmed", false))).not.toMatch(/\d F\b|francs/u);
});

test("its shop has moved: whoever still collects it reads the new address, then the one they joined at (FQ176; T72)", () => {
  const { movedTo: plan } = labPlans;
  const moved = (more: Partial<TheirPlan> = {}) => planViewOf({ ...plan, ...more }, NOW).moved;
  expect(moved()).toEqual({
    title: "La boutique a changé d’adresse",
    lines: [
      "Nouvelle adresse\u00a0: Avenue de la Liberté",
      "Repère · À côté de la station-service",
      "Ancienne adresse\u00a0: Rue du marché",
    ],
  });
  // Nobody else has anything to collect: whoever joins next reads it as they pay.
  const { place } = plan;
  if (!place) throw new Error("no place");
  for (const none of [
    moved({ place: null }),
    moved({ place: { ...place, state: "ended", ended: "buyer_cancelled" } }),
    moved({ state: "successful", finalPrice: 10_000, place: { ...place, state: "counted", balance: null } }),
    moved({ moved: null }),
  ])
    expect(none).toBeNull();
  // Its price is set, and it's still to collect.
  const toCollect = { ...place, state: "counted", balance: 7_000, pickupId: "res_ventilateur" } as const;
  expect(moved({ state: "successful", finalPrice: 10_000, place: toCollect })).not.toBeNull();
});

test("a place that's gone has its own page: what became of it and of its money, in the partner's word (T34, T35)", () => {
  const over = (plan: TheirPlan) => planViewOf(plan, TELE).over;
  const said = (plan: TheirPlan) => {
    const one = over(plan);
    return [one?.title, one?.line, one?.refund?.label, plain(one?.refund?.amount.text), one?.refund?.state].map(
      (text) => (text ? plain(text) : null),
    );
  };
  expect(said(labPlans.left)).toEqual([
    "Participation annulée",
    "Ton argent va te revenir.",
    "Montant à rembourser",
    "2 500 F CFA",
    "À venir",
  ]);
  expect(said(labPlans.leftInProgress).slice(1)).toEqual([
    "Ton remboursement est en cours.",
    "Montant à rembourser",
    "2 500 F CFA",
    "En cours",
  ]);
  // « Remboursé » once the partner has confirmed it, and never before (T34).
  expect(said(labPlans.leftBack).slice(1)).toEqual([
    "Ton argent est revenu sur ton moyen de paiement.",
    "Montant remboursé",
    "2 500 F CFA",
    "Confirmé",
  ]);
  for (const plan of [labPlans.left, labPlans.leftInProgress]) {
    expect(every(over(plan))).not.toMatch(/remboursé|confirmé/iu);
    expect(over(plan)?.follow).toEqual({ paymentId: "pay_tele", label: "Suivre mon remboursement" });
  }
  expect(over(labPlans.leftBack)?.follow?.label).toBe("Voir mon paiement");
  // Coming back is a choice of its own, in its own words.
  expect(planViewOf(labPlans.left, TELE).join?.text).toBe("Participer de nouveau");
  // The plan's own page says it for a payment that failed, a place that stands, or the plan's own end.
  for (const plan of [
    labPlans.notPaid,
    labPlans.joined,
    labPlans.paying,
    labPlans.lost,
    labPlans.stopped,
    labPlans.fan,
  ])
    expect(planViewOf(plan, NOW).over).toBeNull();
  // The partner says again that it isn't settled: that's what is said, not that the money comes back (T35).
  const { place: refused } = labPlans.lost;
  if (!refused) throw new Error("the Lab's place lost for want of room");
  const again = planViewOf({ ...labPlans.lost, place: { ...refused, checking: true } }, NOW);
  expect([again.over, again.place?.title, plain(again.place?.body?.text)]).toEqual([
    null,
    "Paiement en vérification",
    "Ne paie pas une deuxième fois.",
  ]);
  // Who left meanwhile is told so; the plan's own page, opened from there, that nothing is paid again.
  const { place: gone } = labPlans.left;
  if (!gone) throw new Error("the Lab's cancelled place");
  const early = over({ ...labPlans.left, place: { ...gone, checking: true, refund: null, settled: null } });
  expect([early?.title, early?.line, early?.waiting?.title]).toEqual([
    "Participation annulée",
    "Si ton paiement passe quand même, ton argent te revient.",
    "Paiement en vérification",
  ]);
  expect(over(labPlans.left)?.waiting).toBeNull();
  // Nothing was ever taken: nothing of it is left to say, and it's a plan like any other.
  const never = planViewOf({ ...labPlans.left, place: { ...gone, refund: null, settled: "failed" } }, TELE);
  expect([never.over, never.place?.title, never.place?.body]).toEqual([null, null, null]);
  // The phone's copy knows that they left, and nothing of the money.
  const { place } = labPlans.left;
  if (!place) throw new Error("the Lab's cancelled place");
  const kept = over({ ...labPlans.left, place: { ...place, refund: null, paymentId: null } });
  expect([kept?.title, kept?.line, kept?.refund, kept?.follow]).toEqual(["Participation annulée", null, null, null]);
});

test("collected, and its payment taken back since: nothing is said to be paid, and the payment's own words say it (T34)", () => {
  const { place } = labPlans.won;
  if (!place) throw new Error("no place");
  const now = Date.parse(labPlans.decided);
  const outcome = (more: Partial<typeof place>) =>
    planViewOf({ ...labPlans.won, place: { ...place, ...more } }, now).outcome;
  expect(every(outcome({}))).toContain("3\u202f000");
  const back = outcome({ paid: 0, balance: null, settled: "reversed" });
  expect(every(back)).not.toMatch(/(^|[^\d\u202f])0\sF/u);
  expect(every(back)).toContain(tb("payments.states.reversed"));
});

test("the partner's fees are said apart, and only when there are any (T38)", () => {
  expect(plain(planViewOf(labPlans.fees, NOW).offer?.upfront?.text)).toBe("Acompte : 3 000 F + 100 F de frais");
  const says = (planTermsOf(labPlans.fees, NOW) ?? []).map((one) => plain(one.text));
  expect(says[2]).toBe("Pour participer, tu paies 3 000 F CFA + 100 F CFA de frais. Au retrait, tu paies le reste.");
  // The product's money comes back; nothing is promised of the fees (spec §13).
  for (const one of [says[5], says[6]]) {
    expect(one).toContain("Ce que tu as payé pour le produit te revient en entier.");
    expect(one).not.toContain("Ce que tu as payé te revient");
  }
  expect(every([planViewOf(labPlans.fan, NOW), planTermsOf(labPlans.fan, NOW)])).not.toContain("frais");
});

test("the exact product is told by what its title doesn't say (T64)", () => {
  const phone = {
    ...labPlans.fan,
    entry: {
      ...labPlans.fan.entry,
      title: "Téléphone Alpha 5",
      attributes: [{ key: "storage", label: "Mémoire", display: "128 Go", onCard: true }],
    },
  };
  expect(planViewOf(phone, NOW).exact).toContain("128 Go");
  expect(line(phone)?.exact).toContain("128 Go");
  expect(line(phone)?.spoken).toContain("128 Go");
  expect(planViewOf(labPlans.fan, NOW).exact).toBe("");
});

test("the hour the price is set: about when before, the real one after (FQ137)", () => {
  const view = planViewOf(labPlans.successful, Date.parse(labPlans.decided));
  expect(plain(view.fixed?.text)).toBe("Prix fixé le 4 décembre à 18:06.");
  expect(plain(view.fixed?.spoken)).toBe("Prix fixé le vendredi 4 décembre 2026 à 18:06.");
  expect(view.final).toBe(true);
  expect(plain(view.progress?.count)).toBe("30 sur 30");
  for (const [plan, now] of [STATES.running, STATES.verifying, STATES.unsuccessful, STATES.cancelled] as const)
    expect(planViewOf(plan, now).fixed).toBeNull();
});

test("a minimum of one buyer, and a first step of one, are said in French", () => {
  const { fan, unsuccessful } = labPlans;
  const one = {
    ...fan,
    minimum: 1,
    tiers: [
      { from: 1, to: 1, price: 15_000, current: false },
      { from: 2, to: 30, price: 13_500, current: true },
    ],
  };
  const view = planViewOf(one, NOW);
  expect(view.tiers.map((tier) => tier.pieces)).toEqual(["1 pièce", "2 à 30 pièces"]);
  // One for the plan's minimum alone says how many that is.
  const alone = {
    ...one,
    minimum: 3,
    tiers: [
      { ...one.tiers[0], from: 3, to: 3 },
      { ...one.tiers[1], from: 4 },
    ],
  };
  const steps = planViewOf(alone as TheirPlan, NOW).tiers;
  expect(steps.map((tier) => tier.pieces)).toEqual(["3 pièces", "4 à 30 pièces"]);
  expect(plain(steps[0]?.spoken)).toContain("3 pièces, ");
  expect(plain(view.tiers[0]?.spoken)).toBe("1 pièce, 15000 francs CFA");
  expect(view.offer?.back).toEqual([]);
  expect(plain(planTermsOf(one, NOW)?.at(-1)?.text)).toBe(
    "Il s’arrête si la boutique ou Mon Bro l’annule. Ce que tu as payé te revient en entier.",
  );
  const status = (more: Partial<TheirPlan>) =>
    planViewOf({ ...unsuccessful, ...more }, Date.parse(labPlans.decided)).status;
  const over = (more: Partial<TheirPlan>) => status(more)?.body ?? null;
  // One without a minimum never says that it missed one: nobody's payment was confirmed.
  expect(status({ minimum: 1, confirmed: 0 })).toMatchObject({
    title: "Ce plan est terminé",
    body: "Aucun paiement confirmé à la fin.",
  });
  expect(plain(over({ confirmed: 1 }))).toBe("1 pièce réservée sur les 10 nécessaires. Le plan est terminé.");
});

test("what no longer can happen is no longer said: a lower price, a place given back, a price that goes up", () => {
  const { fan, full } = labPlans;
  const priceTerm = (plan: TheirPlan) => plain(planTermsOf(plan, NOW)?.[1]?.text);
  const best = { ...fan, price: 10_000, next: null };
  expect(priceTerm(best)).not.toContain("baisse");
  expect(priceTerm(best)).toContain("remonter");
  // At its highest already, it can't go up.
  expect(priceTerm({ ...fan, price: fan.maximum })).not.toContain("remonter");
  expect(priceTerm({ ...fan, suspended: true })).not.toContain("baisse");
  const closed = "2026-12-02T08:00:00Z";
  expect(priceTerm({ ...best, cancelBefore: closed })).not.toContain("remonter");
  const said = (more: Partial<TheirPlan>) => planViewOf({ ...full, ...more }, NOW).status?.body ?? null;
  expect(said({ confirmed: 30 })).not.toBeNull();
  expect(said({ cancelBefore: closed })).not.toBeNull();
  expect(said({ confirmed: 30, cancelBefore: closed })).toBeNull();
});

test("one more buyer, and one confirmed payment, are said in the singular", () => {
  const one = { ...labPlans.fan, minimum: 1, confirmed: 1, next: { missing: 1, price: 12_000 } };
  const view = planViewOf(one, NOW);
  expect(plain(view.progress?.spoken)).toBe("1 pièce réservée sur 30");
  expect(plain(view.offer?.next?.spoken)).toBe("Encore 1 pièce pour passer à 12000 francs CFA.");
  expect(plain(planViewOf({ ...one, confirmed: 0 }, NOW).progress?.spoken)).toBe("0 pièce réservée sur 30");
});

test("« Prix final » is said of a plan that succeeded, and in no other state (T36, T37)", () => {
  for (const [stage, [plan, now]] of Object.entries(STATES)) {
    const words = every([planViewOf(plan, now), line(plan, now), planTermsOf(plan, now)]);
    expect([stage, /prix\s+final/iu.test(words)]).toEqual([stage, stage === "successful"]);
    expect([stage, /provisoire/iu.test(words)]).toEqual([
      stage,
      // One still at its first price says « prix de départ ».
      plan.price !== null && plan.confirmed >= plan.minimum && plan.price < plan.maximum && stage !== "ended",
    ]);
  }
});

test("a price below the first one has it crossed out, and no other does; how low it can go, only while it can (T28)", () => {
  const lowered = (plan: TheirPlan) => ({ ...plan, confirmed: 20, price: 12_000 });
  for (const [plan, now] of [
    ...Object.values(STATES),
    [teleReached, TELE],
    [teleLower, TELE],
    [lowered(labPlans.suspended), NOW],
    [lowered(labPlans.verifying), AFTER],
  ] as const) {
    const view: PlanView = planViewOf(plan, now);
    const provisional = /provisoire/iu.test(view.price?.label ?? "");
    expect([plan.id, now, view.price?.start?.text]).toEqual([
      plan.id,
      now,
      provisional ? formatAmountShort(plan.maximum) : undefined,
    ]);
    if (provisional) expect(plan.price).toBeLessThan(plan.maximum);
    const open = ["scheduled", "running", "full"].includes(stageAt(plan, now, plan.serverTime));
    const falls = open && plan.price !== null && plan.lowest !== null && plan.price > plan.lowest;
    expect([plan.id, now, view.price?.lower != null]).toEqual([plan.id, now, falls]);
    if (view.price === null || view.final) expect(view.tiers).toEqual([]);
  }
  // Its price can't fall any more, and hasn't.
  for (const [plan, now] of [STATES.suspended, STATES.verifying] as const) {
    const { price } = planViewOf(plan, now);
    expect([price?.beside, price && plain(priceSpoken(price))]).toEqual([
      "prix de départ",
      "Prix de départ, 13500 francs CFA",
    ]);
  }
  const suspended = planViewOf(lowered(labPlans.suspended), NOW).price;
  expect(suspended && plain(priceSpoken(suspended))).toBe(
    "Prix de départ, 13500 francs CFA. Prix provisoire, 12000 francs CFA",
  );
});

test("the price set on another day than the plan's last says which one (T4)", () => {
  const late = { ...labPlans.fan, closesAt: "2026-12-04T23:55:00.000Z", resultAt: "2026-12-05T00:05:00.000Z" };
  const said = "Le prix est fixé le 5 décembre vers 00:05, une fois les derniers paiements vérifiés.";
  expect(plain(planTermsOf(late, NOW)?.[4]?.text)).toContain(said);
  const verifying = { ...labPlans.verifying, closesAt: late.closesAt, resultAt: late.resultAt };
  expect(plain(planViewOf(verifying, Date.parse(verifying.serverTime)).status?.body)).toContain(said);
});

test("with fees, the conditions say that they come on top of the first price (T38)", () => {
  const upfront = { kind: "deposit", amount: 2_500, fees: 100, total: 2_600 } as const;
  expect(plain(planTermsOf({ ...tele, upfront }, TELE)?.[0]?.text)).toBe(
    "14 000 F CFA, frais à part. Le prix ne peut pas monter plus haut.",
  );
  // On a card, which says no sum to pay, that they come on top; the page says them with it, and only there.
  const fees = { ...tele, upfront };
  expect(planLineOf(fees, TELE, tele.serverTime)?.spoken).toContain("Frais à part");
  expect(homePlanOf(fees, TELE, tele.serverTime).price?.apart).toBe("Frais à part");
  expect([planViewOf(fees, TELE).price?.apart, planLineOf(tele, TELE, tele.serverTime)?.price.apart]).toEqual([
    null,
    null,
  ]);
  expect(plain(planViewOf({ ...tele, upfront }, TELE).offer?.upfront?.text)).toBe("Acompte : 2 500 F + 100 F de frais");
});

test("with fees, too few buyers bring back what was paid for the product, and no more (spec §13)", () => {
  expect(plain(planViewOf(labPlans.fees, NOW).offer?.back[0])).toBe(
    "Moins de 10 pièces réservées à la fin : ce que tu as payé pour le produit te revient.",
  );
  expect(plain(planViewOf(labPlans.fan, NOW).offer?.back[0])).toBe(
    "Moins de 10 pièces réservées à la fin : ton acompte te revient.",
  );
});

test("a plan that has stopped has nothing to reach, to pay or to read before joining", () => {
  for (const [plan, now] of [
    STATES.ended,
    STATES.verifying,
    STATES.successful,
    STATES.unsuccessful,
    STATES.cancelled,
  ] as const) {
    expect(planViewOf(plan, now).offer).toBeNull();
    expect(planTermsOf(plan, now)).toBeNull();
    expect(line(plan, now)).toBeNull();
  }
  // No price from a copy whose end has passed: only the server knows what became of it.
  for (const [plan, now] of [STATES.ended, STATES.unsuccessful, STATES.cancelled] as const)
    expect(planViewOf(plan, now).price).toBeNull();
});

test("the first price: crossed out once the price is below it, never beside the final one (ADR-106)", () => {
  const start = (plan: TheirPlan, now = TELE) => plain(planViewOf(plan, now).price?.start?.text);
  expect([start(tele), start(teleReached), start(teleLower)]).toEqual(["", "", "14 000 F"]);
  expect(start(...STATES.successful)).toBe("");
  // The conditions say what it is, first.
  expect(planTermsOf(tele, TELE)?.[0]?.id).toBe("start");
  expect(plain(planTermsOf(tele, TELE)?.[0]?.text)).toBe("14 000 F CFA. Le prix ne peut pas monter plus haut.");
});

test("the conditions: seven answers from the plan's own terms (ai §10.3; T73)", () => {
  const says = (plan: TheirPlan, now = NOW) =>
    (planTermsOf(plan, now) ?? []).map((one) => [one.title, plain(one.text)]);
  expect(says(labPlans.fan)).toEqual([
    ["Le prix de départ", "13 500 F CFA. Le prix ne peut pas monter plus haut."],
    ["Le prix", "13 500 F CFA, avec 17 pièces réservées sur 30. Il baisse quand d’autres paient."],
    ["Acompte", "Pour participer, tu paies 3 000 F CFA. Au retrait, tu paies le reste."],
    [
      "Au retrait",
      "Il te reste 10 500 F CFA à payer, ou moins si le prix est plus bas à la fin. Du samedi 5 décembre à 8 h au vendredi 11 décembre à 18 h.",
    ],
    [
      "La fin du plan",
      "Le vendredi 4 décembre à 18 h. Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. Il est le même pour tous.",
    ],
    ["Annuler", "Tu peux annuler jusqu’au vendredi 4 décembre à 18 h. Ce que tu as payé te revient en entier."],
    [
      "Si le plan s’arrête",
      "Il s’arrête s’il a moins de 10 pièces réservées à la fin, ou si la boutique ou Mon Bro l’annule. Ce que tu as payé te revient en entier.",
    ],
  ]);
  const rice = says(labPlans.rice);
  expect(rice[2]).toEqual([
    "Paiement intégral",
    "Pour participer, tu paies le prix de départ, 12 500 F CFA. Si le prix est plus bas à la fin, la différence te revient.",
  ]);
  expect(rice[3]).toEqual(["Au retrait", "Rien à payer. Du lundi 7 décembre à 8 h au samedi 12 décembre à 18 h."]);
  // What's left at the counter: one sum, and that it may be less while the price can still move.
  const left = (plan: TheirPlan) => says(plan, TELE)[3]?.[1];
  for (const plan of [teleReached, teleLower])
    expect(left(plan)).toContain("Il te reste 11 500 F CFA à payer, ou moins si le prix est plus bas à la fin. Du");
  expect(left({ ...teleReached, lowest: 14_000 })).toContain("Il te reste 11 500 F CFA à payer. Du");
  // Fallen as low as it goes: the sum is still the first price's, so less is what it will be (T28, T38).
  const best = { ...teleLower, price: teleLower.lowest, next: null };
  expect(best.price).toBeLessThan(teleLower.maximum);
  expect(left(best)).toContain("Il te reste 11 500 F CFA à payer, ou moins si le prix est plus bas à la fin. Du");
  // Before enough have paid there's no price « provisoire » yet: the one from the fewest buyers is said.
  expect(says(tele, TELE)[1]).toEqual([
    "Le prix",
    "14 000 F CFA, dès 3 pièces réservées. Il baisse quand d’autres paient.",
  ]);
  expect([teleReached, teleLower].map((one) => says(one, TELE)[1]?.[0])).toEqual(["Le prix", "Le prix provisoire"]);
  const late = { ...labPlans.fan, cancelBefore: "2026-12-02T08:00:00.000Z" };
  expect(says(late)[5]).toEqual(["Annuler", "On ne peut plus annuler depuis le mercredi 2 décembre à 8 h."]);
});
