// A plan's card in « Mes boutiques » beside its card in « Les bons plans » (src/shops/newsWords.ts, src/plans/planWords.ts;
// B37, ADR-100, ADR-106): the same price, said to be what it is wherever it's shown (T28), with its fees and, by ear, its end
// in full (T4, T38).
import { labPlans } from "../fixtures/lab.ts";
import type { TheirPlan } from "../src/api/plans.ts";
import { planLineOf } from "../src/plans/planWords.ts";
import { newsViewOf } from "../src/shops/newsWords.ts";

const { fan, tele, teleReached, teleLower, full } = labPlans;
const FEES = { kind: "deposit", amount: 2_500, fees: 100, total: 2_600 } as const;
const plain = (text: string | null | undefined) => (text ?? null)?.replace(/\s/gu, " ") ?? null;

const both = (plan: TheirPlan) => {
  const now = Date.parse(plan.serverTime);
  const line = planLineOf(plan, now, plan.serverTime);
  if (!line) throw new Error("no line");
  const news = newsViewOf(
    {
      id: "n1",
      kind: "new_plan",
      at: plan.opensAt,
      more: 0,
      shop: { id: "bq_debby", name: "Debby Shop", zone: { id: "zone_gounghin", name: "Gounghin" } },
      plan,
    },
    now,
    plan.serverTime,
    null,
  );
  if (!news) throw new Error("no news");
  return { line, news };
};

test.each(Object.entries({ fan, tele, teleReached, teleLower, full, fees: { ...tele, upfront: FEES } }))(
  "%s: its price is named as on its own card, with its fees",
  (_name, plan) => {
    const { line, news } = both(plan);
    expect([news.price, news.beside, news.apart]).toEqual([
      line.price.amount.text,
      line.price.beside,
      line.price.apart,
    ]);
    // By ear: what the price is, its fees, and its end with the day and the hour.
    for (const said of [line.price.label, line.when.spoken, line.price.apart])
      if (said) expect(news.spoken).toContain(said);
  },
);

test("a price that isn't the last one never stands alone: the first price, the one for now, or from how many pieces (T28)", () => {
  expect([tele, teleReached, teleLower].map((plan) => plain(both(plan).news.beside))).toEqual([
    "dès 3 pièces réservées",
    "prix de départ",
    "prix provisoire",
  ]);
  expect(plain(both({ ...tele, upfront: FEES }).news.apart)).toBe("Frais à part");
  expect(plain(both(tele).news.spoken)).toContain("Fin le vendredi 1er janvier 2027 à 20 h");
});
