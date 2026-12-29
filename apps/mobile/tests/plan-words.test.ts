// Plans d'offre in a buyer's words (src/plans/planWords.ts; Stage 6, slice 2): what a line and a page say at an
// instant of the server's (T1), that a price never goes without its maximum and what is paid now (T28), that
// « Prix final » belongs to the result alone (T36, T37), and that every figure is the server's (T30, T39).
import { labPlans } from "../fixtures/lab.ts";
import type { TheirPlan } from "../src/api/plans.ts";
import {
  endsOfPlan,
  pastOfPlan,
  planLineOf,
  planNews,
  planTermsOf,
  planViewOf,
  stageAt,
  type PlanView,
} from "../src/plans/planWords.ts";

const NOW = Date.parse(labPlans.now);
const AFTER = Date.parse(labPlans.after);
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
  suspended: ["Ce plan ne prend plus de nouveaux acheteurs", null, "Ce plan ne prend plus de nouveaux acheteurs"],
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
    "7 acheteurs sur les 10 nécessaires. Le plan est terminé.",
    "Minimum non atteint. 7 acheteurs sur les 10 nécessaires. Le plan est terminé.",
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

test("a line: the price with its maximum and what is paid now, the count, until when (T28, T30)", () => {
  const fan = line(labPlans.fan);
  expect(plain(fan?.price)).toBe("13 500 F CFA");
  expect(plain(fan?.maximum)).toBe("15 000 F CFA");
  expect(plain(fan?.upfront)).toBe("Acompte · 3 000 F CFA");
  expect(plain(fan?.count)).toBe("17/30 paiements confirmés");
  expect(fan?.held).toBeNull();
  expect(plain(fan?.when)).toBe("Jusqu’au vendredi 4 décembre à 18 h");
  expect(plain(fan?.spoken)).toBe(
    "Ventilateur sur pied 16 pouces. Boutique A · Gounghin. Prix collectif provisoire, 13500 francs CFA. Maximum, 15000 francs CFA. Acompte · 3000 francs CFA. 17 paiements confirmés sur 30. Jusqu’au vendredi 4 décembre 2026 à 18 h",
  );
  expect(plain(line(labPlans.rice)?.upfront)).toBe("Paiement intégral · 14 000 F CFA");
  expect(plain(line(labPlans.full)?.held)).toBe("Complet pour le moment");
  expect(plain(line(labPlans.full)?.spoken)).toContain("Complet pour le moment. Jusqu’au");
  expect(plain(line(labPlans.suspended)?.held)).toBe("Ce plan ne prend plus de nouveaux acheteurs");
  expect(plain(line(labPlans.scheduled)?.when)).toBe("Ouvre le jeudi 3 décembre à 8 h");
});

test("the page: the ladder with the price now marked, what's missing, the dates (F03)", () => {
  const view = planViewOf(labPlans.fan, NOW);
  expect(plain(view.facts)).toBe("Neuf · garantie 6 mois");
  expect(view.shop).toBe("Boutique A · Gounghin");
  expect(plain(view.offer?.next?.text)).toBe("Encore 3 pour atteindre 12 000 F CFA");
  expect(view.tiers.map((one) => [one.buyers, plain(one.amount), one.marks, one.current])).toEqual([
    ["1 à 9 acheteurs", "15 000 F CFA", ["Maximum"], false],
    ["10 à 19", "13 500 F CFA", ["Actuel"], true],
    ["20 à 29", "12 000 F CFA", [], false],
    ["30", "10 000 F CFA", ["Objectif"], false],
  ]);
  expect(plain(view.tiers[1]?.spoken)).toBe("De 10 à 19 acheteurs, 13500 francs CFA. Actuel");
  expect(plain(view.tiers[3]?.spoken)).toBe("30 acheteurs, 10000 francs CFA. Objectif");
  expect(view.offer?.dates.map((one) => plain(one.text))).toEqual([
    "Jusqu’au vendredi 4 décembre à 18 h",
    "Retrait du 5 décembre au 11 décembre à 18 h",
  ]);
  // By ear, both days in full (T4).
  expect(plain(view.offer?.dates.at(-1)?.spoken)).toBe(
    "Retrait du samedi 5 décembre 2026 à 8 h au vendredi 11 décembre 2026 à 18 h",
  );
  expect(view.offer?.notes.map(plain)).toEqual([
    "Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun.",
  ]);
  expect(plain(planViewOf(labPlans.rice, NOW).offer?.notes.at(-1))).toBe(
    "Tu paies le maximum ; si le prix est plus bas à la fin, la différence te revient.",
  );
});

test("the maximum stays on the ladder while the price is on its first step (T28)", () => {
  expect(planViewOf(labPlans.below, NOW).tiers[0]?.marks).toEqual(["Maximum", "Actuel"]);
});

test("the partner's fees are said apart, and only when there are any (T38)", () => {
  expect(plain(planViewOf(labPlans.fees, NOW).offer?.upfront?.text)).toBe("Acompte · 3 000 F CFA + 100 F CFA de frais");
  const says = (planTermsOf(labPlans.fees, NOW) ?? []).map((one) => plain(one.text));
  expect(says[2]).toBe("Tu paies 3 000 F CFA + 100 F CFA de frais maintenant. Au retrait, tu paies le reste.");
  // The product's money comes back; nothing is promised of the fees (spec §13).
  for (const one of [says[5], says[6]]) {
    expect(one).toContain("Ce que tu as payé pour le produit te revient en entier.");
    expect(one).not.toContain("Ce que tu as payé te revient");
  }
  expect(plain(planViewOf(labPlans.fees, NOW).offer?.notes[0])).toBe(
    "Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent du produit revient à chacun.",
  );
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
  expect(view.price?.now).toBe(false);
  expect(plain(view.count?.text)).toBe("30/30 paiements confirmés");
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
  expect(view.tiers.map((tier) => tier.buyers)).toEqual(["1 acheteur", "2 à 30"]);
  // One for the plan's minimum alone says how many that is.
  const alone = {
    ...one,
    minimum: 3,
    tiers: [
      { ...one.tiers[0], from: 3, to: 3 },
      { ...one.tiers[1], from: 4 },
    ],
  };
  expect(planViewOf(alone as TheirPlan, NOW).tiers.map((tier) => tier.buyers)).toEqual(["3 acheteurs", "4 à 30"]);
  expect(plain(planViewOf(alone as TheirPlan, NOW).tiers[0]?.spoken)).toContain("3 acheteurs, ");
  expect(plain(view.tiers[0]?.spoken)).toBe("1 acheteur, 15000 francs CFA. Maximum");
  expect(view.offer?.notes).toEqual([]);
  expect(plain(planTermsOf(one, NOW)?.at(-1)?.text)).toBe(
    "Il s’arrête si la boutique l’annule. Ce que tu as payé te revient en entier.",
  );
  const over = (more: Partial<TheirPlan>) =>
    planViewOf({ ...unsuccessful, ...more }, Date.parse(labPlans.decided)).status?.body ?? null;
  expect(over({ minimum: 1, confirmed: 0 })).toBeNull();
  expect(plain(over({ confirmed: 1 }))).toBe("1 acheteur sur les 10 nécessaires. Le plan est terminé.");
});

test("what no longer can happen is no longer said: a lower price, a place given back, a price that goes up", () => {
  const { fan, full } = labPlans;
  const priceTerm = (plan: TheirPlan) => plain(planTermsOf(plan, NOW)?.[1]?.text);
  expect(priceTerm({ ...fan, next: null })).not.toContain("baisse");
  expect(priceTerm({ ...fan, next: null })).toContain("remonter");
  const closed = "2026-12-02T08:00:00Z";
  expect(priceTerm({ ...fan, cancelBefore: closed })).not.toContain("remonter");
  const said = (more: Partial<TheirPlan>) => planViewOf({ ...full, ...more }, NOW).status?.body ?? null;
  expect(said({ confirmed: 30 })).not.toBeNull();
  expect(said({ cancelBefore: closed })).not.toBeNull();
  expect(said({ confirmed: 30, cancelBefore: closed })).toBeNull();
});

test("one more buyer, and one confirmed payment, are said in the singular", () => {
  const one = { ...labPlans.fan, confirmed: 1, next: { missing: 1, price: 12_000 } };
  const view = planViewOf(one, NOW);
  expect(plain(view.count?.text)).toBe("1/30 paiement confirmé");
  expect(plain(view.offer?.next?.spoken)).toBe("Encore 1 acheteur pour atteindre 12000 francs CFA");
  expect(plain(planViewOf({ ...one, confirmed: 0 }, NOW).count?.spoken)).toBe("0 paiement confirmé sur 30");
});

test("« Prix final » is said of a plan that succeeded, and in no other state (T36, T37)", () => {
  for (const [stage, [plan, now]] of Object.entries(STATES)) {
    const words = every([planViewOf(plan, now), line(plan, now), planTermsOf(plan, now)]);
    expect([stage, /prix\s+final/iu.test(words)]).toEqual([stage, stage === "successful"]);
    expect([stage, /provisoire/iu.test(words)]).toEqual([
      stage,
      ["running", "full", "suspended", "scheduled", "verifying"].includes(stage),
    ]);
  }
});

test("wherever the price is provisional, the maximum is with it (T28)", () => {
  for (const [plan, now] of Object.values(STATES)) {
    const view: PlanView = planViewOf(plan, now);
    if (/provisoire/iu.test(view.price?.label ?? "")) expect(view.tiers[0]?.marks[0]).toBe("Maximum");
    else expect(view.tiers).toEqual([]);
  }
});

test("the price set on another day than the plan's last says which one (T4)", () => {
  const late = { ...labPlans.fan, closesAt: "2026-12-04T23:55:00.000Z", resultAt: "2026-12-05T00:05:00.000Z" };
  const said = "Le prix est fixé le 5 décembre vers 00:05, une fois les derniers paiements vérifiés.";
  expect(plain(planTermsOf(late, NOW)?.[4]?.text)).toContain(said);
  const verifying = { ...labPlans.verifying, closesAt: late.closesAt, resultAt: late.resultAt };
  expect(plain(planViewOf(verifying, Date.parse(verifying.serverTime)).status?.body)).toContain(said);
});

test("with fees, too few buyers bring back what was paid for the product, and no more (spec §13)", () => {
  expect(plain(planViewOf(labPlans.fees, NOW).offer?.notes[0])).toBe(
    "Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent du produit revient à chacun.",
  );
  expect(plain(planViewOf(labPlans.fan, NOW).offer?.notes[0])).toBe(
    "Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun.",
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

test("the conditions: seven answers from the plan's own terms (ai §10.3; T73)", () => {
  const says = (plan: TheirPlan, now = NOW) =>
    (planTermsOf(plan, now) ?? []).map((one) => [one.title, plain(one.text)]);
  expect(says(labPlans.fan)).toEqual([
    ["Le maximum", "Tu ne paieras jamais plus de 15 000 F CFA pour ce produit."],
    [
      "Le prix provisoire",
      "13 500 F CFA, avec 17 paiements confirmés sur 30. Il baisse quand d’autres paient. Il peut remonter si quelqu’un annule.",
    ],
    ["Acompte", "Tu paies 3 000 F CFA maintenant. Au retrait, tu paies le reste."],
    ["Au retrait", "Il te reste 10 500 F CFA à payer au prix provisoire, 12 000 F CFA au maximum."],
    [
      "La fin du plan",
      "Le vendredi 4 décembre à 18 h. Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. Il est le même pour tous.",
    ],
    ["Annuler", "Tu peux annuler jusqu’au vendredi 4 décembre à 18 h. Ce que tu as payé te revient en entier."],
    [
      "Si le plan s’arrête",
      "Il s’arrête s’il a moins de 10 acheteurs à la fin, ou si la boutique l’annule. Ce que tu as payé te revient en entier.",
    ],
  ]);
  const rice = says(labPlans.rice);
  expect(rice[2]).toEqual([
    "Paiement intégral",
    "Tu paies le maximum maintenant, 14 000 F CFA. Si le prix est plus bas à la fin, la différence te revient.",
  ]);
  expect(rice[3]).toEqual(["Au retrait", "Rien à payer."]);
  const late = { ...labPlans.fan, cancelBefore: "2026-12-02T08:00:00.000Z" };
  expect(says(late)[5]).toEqual(["Annuler", "On ne peut plus annuler depuis le mercredi 2 décembre à 8 h."]);
});
