// What a shop reads of its own Plan d'offre (Stage 6, slice 8; ux §16, §17; spec §10, §12; T1, T28, T34, T36, T37, T47):
// src/pro/shopPlanWords.ts, over the Lab's plans, which hold handoff 8's own figures.
import { formatAmountShort, spokenAmount } from "@monbro/domain/format";

import { labShopPlans } from "../fixtures/lab.ts";
import type { ShopPlan } from "../src/api/branchPlans.ts";
import { tp } from "../src/copy/index.ts";
import { fieldsOfPlan, moves, shopPlanLineOf, shopPlanNews, shopPlanViewOf } from "../src/pro/shopPlanWords.ts";

const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const at = (plan: ShopPlan) => Date.parse(plan.serverTime);
const viewOf = (plan: ShopPlan, may = true, now = at(plan), counts = may) => shopPlanViewOf(plan, now, { may, counts });
const texts = (lines: readonly { text: string }[]) => lines.map(({ text }) => plain(text));
/** How many have paid, then who is paying and what is free, as the page draws them. */
const figures = ({ progress, others }: ReturnType<typeof viewOf>) => [
  progress && `${progress.count} ${progress.what}`,
  others?.text,
];
const dates = (view: ReturnType<typeof viewOf>) => texts(view.dates.map(({ said }) => said));
/** Every word of a view, by eye and by ear. */
const all = (plan: ShopPlan) => plain(JSON.stringify(viewOf(plan)));
const { running, full, reopened, early, soon, short, halted, verifying, sold, exceptions, missed, cancelled } =
  labShopPlans;

test("M14 / En cours: three figures apart, the price with its maximum, the next one, its end by its day (T28, T37, T48)", () => {
  const view = viewOf(running);
  expect(view.status).toBeNull();
  expect(view.price?.label).toBe("Prix provisoire");
  // The plan's own prices are short on its page (T48), and said whole; what each buyer pays now keeps « F CFA ».
  expect(plain(view.price?.amount.text ?? "")).toBe("12 000 F");
  expect(view.price?.amount.spoken).toBe(spokenAmount(12_000));
  expect(plain(view.most?.text ?? "")).toBe("Maximum : 15 000 F");
  expect(plain(view.upfront?.text ?? "")).toBe("Acompte · 3 000 F CFA");
  // Its starting price while the price can move, never beside the final one; one that gave none says none (ADR-087).
  expect(plain(view.start?.amount.text ?? "")).toBe("18 000 F");
  expect(viewOf(sold).start).toBeNull();
  expect(viewOf({ ...running, start: null }).start).toBeNull();
  expect(figures(view)).toEqual(["24/30 paiements confirmés", "3 paiements en cours · 3 places libres"]);
  expect(view.progress?.spoken).toBe("24 paiements confirmés sur 30");
  expect(view.progress?.share).toBeCloseTo(0.8);
  expect(plain(view.next?.text ?? "")).toBe("Encore 6 pour passer à 10 000 F");
  expect(dates(view)).toEqual(["Jusqu’au vendredi 4 décembre à 18 h", "Retrait du 5 au 11 décembre à 18 h"]);
  // At midnight the day before is whole.
  const whole = { ...running, pickup: { from: "2026-12-05T08:00:00Z", until: "2026-12-12T00:00:00Z" } };
  expect(dates(viewOf(whole))[1]).toBe("Retrait du 5 au 11 décembre");
  // Its hours by ear.
  expect(plain(view.dates[1]?.said.spoken ?? "")).toContain("vendredi 11 décembre 2026 à 18 h");
  // The buyers it needs are there: what too few would do isn't said.
  expect(view.minimum).toBeNull();
  expect(plain(view.card.line)).toBe("Neuf · garantie 6 mois");
});

test("its steps, from the fewest buyers it needs: where the price is now, and the best one, in words (T36, T49)", () => {
  const steps = (plan: ShopPlan) =>
    viewOf(plan).steps.map(({ buyers, amount, mark }) => [buyers, plain(amount), mark].filter(Boolean));
  expect(steps(running)).toEqual([
    ["Dès 5 acheteurs", "15 000 F"],
    ["Dès 10 acheteurs", "13 500 F"],
    ["Dès 20 acheteurs", "12 000 F", "Prix actuel"],
    ["Dès 30 acheteurs", "10 000 F", "Meilleur prix"],
  ]);
  expect(viewOf(running).steps[2]?.spoken).toBe(`Dès 20 acheteurs, ${spokenAmount(12_000)}. Prix actuel`);
  // Under its fewest buyers none is reached yet.
  expect(viewOf(early).steps.some(({ current }) => current)).toBe(false);
  // Published before ADR-085, with a price for fewer buyers than it needs: nobody could pay it, so it isn't a step.
  const older = { ...running, tiers: [{ from: 1, price: 16_000 }, ...running.tiers] };
  expect(steps(older)[0]).toEqual(["Dès 5 acheteurs", "15 000 F"]);
  // One price alone has no steps.
  expect(viewOf({ ...running, tiers: running.tiers.slice(0, 1) }).steps).toEqual([]);
});

test("full, then a place free again: each as it is, one place in the singular", () => {
  expect(viewOf(full).status?.title).toBe("Toutes les places sont prises pour le moment");
  expect(figures(viewOf(full))).toEqual(["28/30 paiements confirmés", "2 paiements en cours · Aucune place libre"]);
  expect(viewOf(reopened).status).toBeNull();
  expect(figures(viewOf(reopened))).toEqual(["29/30 paiements confirmés", "1 place libre"]);
  expect(viewOf(reopened).next?.spoken).toContain("Encore 1 acheteur pour");
});

test("under the buyers it needs: what happens then is said; not yet open: when it opens", () => {
  expect(plain(viewOf(early).minimum ?? "")).toBe(
    "Moins de 5 acheteurs à la fin : le plan s’arrête et l’argent leur revient.",
  );
  expect(plain(viewOf(soon).status?.title ?? "")).toBe("Ouvre le mercredi 2 décembre à 8 h");
  expect(figures(viewOf(soon))).toEqual(["0/30 paiement confirmé", "30 places libres"]);
  expect(dates(viewOf(soon))[0]).toBe("Jusqu’au vendredi 4 décembre à 18 h");
});

test("what stops it is said with why, and those who paid keep their place; a later version's reason is left unsaid", () => {
  const words = ["stops.units_missing", "checkStock", "kept"] as const;
  expect(viewOf(short).status?.body).toBe(words.map((key) => tp(`plans.own.${key}`)).join(" "));
  expect(viewOf(short).short).toBe(true);
  // Nobody new can join: what one more would bring isn't said.
  expect(short.next).not.toBeNull();
  expect(viewOf(short).next).toBeNull();
  expect(dates(viewOf(short))[0]).toContain("Jusqu’au");
  // Whoever doesn't count the stock isn't sent to it (T20).
  const reads = viewOf(short, true, at(short), false);
  expect(reads.short).toBe(false);
  expect(reads.status?.body).toBe(`${tp("plans.own.stops.units_missing")} ${tp("plans.own.kept")}`);
  // Mon Bro's own words, once.
  expect(plain(viewOf(halted).status?.body ?? "")).toBe(
    "Mon Bro a arrêté les nouvelles participations. Nous vérifions la garantie annoncée avec vous avant d’accepter d’autres acheteurs. " +
      tp("plans.own.kept"),
  );
  expect(plain(viewOf({ ...halted, stoppedWhy: null }).status?.body ?? "")).toBe(
    `Mon Bro a arrêté les nouvelles participations. ${tp("plans.own.kept")}`,
  );
  expect(viewOf(halted).short).toBe(false);
  const later = viewOf({ ...halted, stops: ["another_word"] });
  expect(later.status?.title).toBe(tp("plans.own.stopped"));
  expect(later.status?.body).toBe(tp("plans.own.kept"));
  // Stopped before it opens: when it was to open stays.
  const before = viewOf({ ...soon, stops: ["stopped"] });
  expect(before.status?.title).toBe(tp("plans.own.stopped"));
  expect(dates(before).slice(0, 2)).toEqual([
    "Ouvre le mercredi 2 décembre à 8 h",
    "Jusqu’au vendredi 4 décembre à 18 h",
  ]);
});

test("past its end by the server's clock it takes nobody, and no price is said until the server gives one (T1, T36)", () => {
  const view = viewOf(running, true, Date.parse(running.closesAt));
  expect(view.status?.title).toBe("Ce plan est terminé");
  expect(view.price).toBeNull();
  expect([view.progress, view.others, view.upfront]).toEqual([null, null, null]);
  expect(view.steps).toEqual([]);
  expect(view.next).toBeNull();
});

test("the last payments are checked: when the price should be known, never a promise (FQ137)", () => {
  const view = viewOf(verifying);
  expect(plain(view.status?.body ?? "")).toBe(
    "Plus personne ne peut participer. Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés.",
  );
  expect(all({ ...verifying, resultAt: "2026-12-05T00:08:00Z" })).toContain("le 5 décembre vers 00:08");
  // Its price can still move, and no place is offered any more.
  expect(view.price?.label).toBe("Prix provisoire");
  expect(plain(view.most?.text ?? "")).toBe("Maximum : 15 000 F");
  expect(all(verifying)).not.toContain("place libre");
  expect(all(verifying)).not.toContain("places libres");
});

test("until its fewest buyers have paid, a shop reads its first price as they do (T28, T36)", () => {
  const few = { ...running, confirmed: running.minimum - 1, price: running.maximum };
  const view = viewOf(few);
  expect([view.price?.label, plain(view.price?.amount.text ?? "")]).toEqual([
    `Prix dès ${String(running.minimum)} acheteurs`,
    plain(formatAmountShort(running.maximum)),
  ]);
  // The same figure isn't said twice, and what's missing is said to unlock the plan.
  expect(view.most).toBeNull();
  expect([plain(view.next?.text ?? ""), plain(view.next?.spoken ?? "")]).toEqual([
    "Encore 1 pour débloquer le plan",
    "Encore 1 acheteur pour débloquer le plan",
  ]);
  expect(all(few)).not.toContain("provisoire");
  // Offres' line has no steps to tell it from: the amount alone, with what it always is.
  const { tiers, ...line } = few;
  expect(tiers.length).toBeGreaterThan(1);
  expect(shopPlanLineOf(line, at(few), few.serverTime)).toMatchObject({ price: { label: "Maximum" }, most: null });
  // A plan published before ADR-085, whose maximum is above the price of its fewest buyers.
  const older = { ...few, price: running.maximum + 1_000, maximum: running.maximum + 1_000 };
  expect(viewOf(older).price?.label).toBe("Maximum");
});

test("M15 / Réussi: one final price, what's paid online, what's left to collect (T36, T38)", () => {
  const view = viewOf(sold);
  expect(view.price?.label).toBe("Prix final");
  expect(view.price?.kind).toBe("final");
  expect(plain(view.price?.amount.text ?? "")).toBe("10 000 F");
  expect([view.most, view.upfront, view.progress]).toEqual([null, null, null]);
  // Its steps are over with it: one price is left.
  expect(view.steps).toEqual([]);
  expect(view.buyers).toBe("30 acheteurs");
  expect(view.rows.map(({ label, amount }) => [label, plain(amount.text)])).toEqual([
    ["Déjà payé en ligne", "90 000 F CFA"],
    ["À encaisser au comptoir", "210 000 F CFA"],
  ]);
  expect(view.notes).toEqual([]);
  expect(view.cancel).toBeNull();
  expect(view.again).toBe(false);
});

test("M15 / Exceptions: each kind with its number, and nobody named", () => {
  expect(texts(viewOf(exceptions).notes.map(({ said }) => said))).toEqual([
    "26 produits remis sur 30",
    "2 produits pas encore retirés : le délai est passé",
    "1 produit bloqué par un dossier avec le client",
    "1 vente n’a pas abouti",
  ]);
  const { result } = exceptions;
  const other = { ...exceptions, result: { ...result, handedOver: 1, late: 1, onHold: 2, ended: 2 } };
  expect(texts(viewOf(other).notes.map(({ said }) => said))).toEqual([
    "1 produit remis sur 30",
    "1 produit pas encore retiré : le délai est passé",
    "2 produits bloqués par un dossier avec le client",
    "2 ventes n’ont pas abouti",
  ]);
});

test("too few buyers, or cancelled: why, what goes back, and never « remboursé » (T34, T47)", () => {
  expect(viewOf(missed).status?.title).toBe("Minimum non atteint");
  expect(plain(viewOf(missed).status?.body ?? "")).toBe(
    "3 acheteurs sur les 5 nécessaires. Vos pièces sont de nouveau libres.",
  );
  expect(texts(viewOf(missed).notes.map(({ said }) => said))).toEqual(["9 000 F CFA reviennent à 3 acheteurs."]);
  expect(plain(viewOf(cancelled).status?.body ?? "")).toBe(
    "Votre boutique l’a annulé le 3 décembre à 15 h. Vos pièces sont de nouveau libres.",
  );
  const byMonBro = {
    ...cancelled,
    cancelled: {
      at: "2026-12-03T15:00:00Z",
      byShop: false,
      why: "Le modèle en stock n’est pas celui de la fiche publiée.",
    },
  };
  expect(plain(viewOf(byMonBro).status?.body ?? "")).toBe(
    "Mon Bro l’a annulé le 3 décembre à 15 h. Vos pièces sont de nouveau libres. Le modèle en stock n’est pas celui de la fiche publiée.",
  );
  // Its places stayed closed until the end: the shop reads why so few could join.
  const { stoppedWhy } = halted;
  expect(viewOf({ ...missed, stoppedWhy }).status?.body).toContain(
    `Vos pièces sont de nouveau libres. ${tp("plans.own.stops.stopped")} ${stoppedWhy}`,
  );
  expect(texts(viewOf({ ...sold, stoppedWhy }).notes.map(({ said }) => said)).at(-1)).toBe(
    `${tp("plans.own.stops.stopped")} ${stoppedWhy}`,
  );
  for (const plan of [missed, cancelled]) {
    expect(viewOf(plan).price).toBeNull();
    expect(viewOf(plan).again).toBe(true);
    expect(viewOf(plan, false).again).toBe(false);
  }
  const one = viewOf({ ...missed, confirmed: 1, back: 3_000 });
  expect(plain(one.status?.body ?? "")).toContain("1 acheteur sur les 5 nécessaires.");
  expect(texts(one.notes.map(({ said }) => said))).toEqual(["3 000 F CFA reviennent à 1 acheteur."]);
  // One of them had their money already: it goes back to the others alone.
  expect(texts(viewOf({ ...missed, confirmed: 4, back: 9_000 }).notes.map(({ said }) => said))).toEqual([
    "9 000 F CFA reviennent à 3 acheteurs.",
  ]);
  expect(viewOf({ ...missed, confirmed: 1, back: 0 }).notes).toEqual([]);
  const nobody = viewOf({ ...missed, confirmed: 0, back: 0 });
  expect(nobody.status?.body).toContain("Personne n’a payé");
  expect(nobody.notes).toEqual([]);
  for (const plan of Object.values(labShopPlans)) expect(all(plan).toLowerCase()).not.toContain("rembours");
});

test("what cancelling gives back is said before it's asked; for nobody else (T20)", () => {
  expect(plain(viewOf(running).cancel?.text ?? "")).toBe(
    "Il s’arrête pour de bon. 72 000 F CFA reviennent à 24 acheteurs. Un paiement en cours revient aussi, s’il passe.",
  );
  expect(plain(viewOf(soon).cancel?.text ?? "")).toBe("Il s’arrête pour de bon. Personne n’a encore payé.");
  expect(plain(viewOf({ ...running, beingPaid: 0, ifCancelled: { buyers: 1, back: 3_000 } }).cancel?.text ?? "")).toBe(
    "Il s’arrête pour de bon. 3 000 F CFA reviennent à 1 acheteur.",
  );
  expect(viewOf(running, false).cancel).toBeNull();
  // Being checked, the partner took one's payment back: they count for the price, and have their money already (T36).
  const taken = (confirmed: number, buyers: number) =>
    plain(
      viewOf({ ...verifying, confirmed, beingPaid: 0, ifCancelled: { buyers, back: buyers * 3_000 } }).cancel?.text ??
        "",
    );
  expect(taken(28, 27)).toBe("Il s’arrête pour de bon. 81 000 F CFA reviennent à 27 acheteurs.");
  expect(taken(2, 1)).toBe("Il s’arrête pour de bon. 3 000 F CFA reviennent à 1 acheteur.");
  expect(taken(1, 0)).toBe("Il s’arrête pour de bon.");
  expect(taken(0, 0)).toBe("Il s’arrête pour de bon. Personne n’a encore payé.");
});

test("what each buyer pays now: a deposit or the whole price, with its fees apart (T28, T38)", () => {
  const paid = (upfront: ShopPlan["upfront"]) => plain(viewOf({ ...running, upfront }).upfront?.text ?? "");
  expect(paid({ kind: "full", amount: 15_000, fees: 0 })).toBe("Paiement intégral · 15 000 F CFA");
  expect(paid({ kind: "deposit", amount: 3_000, fees: 150 })).toBe("Acompte · 3 000 F CFA + 150 F CFA de frais");
});

test("a line in Offres: where it stands, its price with its maximum while it can move, its count and its end", () => {
  const line = shopPlanLineOf(running, at(running), running.serverTime);
  expect(line.state).toBe("En cours");
  expect([line.price?.label, plain(line.price?.amount.text ?? ""), plain(line.most?.text ?? "")]).toEqual([
    "Prix provisoire",
    "12 000 F",
    "Maximum : 15 000 F",
  ]);
  // The whole card is heard as one, its state with it.
  for (const words of ["En cours", spokenAmount(12_000), "24 paiements confirmés sur 30", "2026 à 18"])
    expect(plain(line.spoken)).toContain(words);
  expect(plain(line.when?.text ?? "")).toBe("Jusqu’au vendredi 4 décembre à 18 h");
  const over = shopPlanLineOf(sold, at(sold), sold.serverTime);
  expect([over.price?.label, over.most]).toEqual(["Prix final", null]);
  expect(over.when).toBeNull();
  expect(shopPlanLineOf(missed, at(missed), missed.serverTime).price).toBeNull();
  // Not open yet, stopped or not: when it opens. Past its end without a word from the server: no figure passes for its result.
  for (const plan of [soon, { ...soon, stops: ["stopped"] }])
    expect(plain(shopPlanLineOf(plan, at(plan), plan.serverTime).when?.text ?? "")).toContain("Ouvre le");
  const ended = shopPlanLineOf(running, Date.parse(running.closesAt), running.serverTime);
  expect([ended.state, ended.price, ended.progress, ended.when]).toEqual(["Terminé", null, null, null]);
});

test("by ear, what it has become; read again while its pieces are still to hand over", () => {
  expect(shopPlanNews(viewOf(verifying))).toContain("Vérification des derniers paiements");
  expect(shopPlanNews(viewOf(sold))).toContain("Prix final");
  expect([running, soon, verifying, sold, exceptions].map(moves)).toEqual([true, true, true, true, true]);
  expect([missed, cancelled].map(moves)).toEqual([false, false]);
  const { result } = sold;
  expect(moves({ ...sold, result: result && { ...result, toHandOver: 0, handedOver: 30, left: 0 } })).toBe(false);
});

test("another plan from its prices: its terms as the editor types them, and none of its days", () => {
  expect(fieldsOfPlan(cancelled)).toMatchObject({
    warranty: "6",
    places: "30",
    minimum: "5",
    rows: [
      { from: "", price: "15000" },
      { from: "10", price: "13500" },
      { from: "20", price: "12000" },
      { from: "30", price: "10000" },
    ],
    starting: "18000",
    upfront: "deposit",
    deposit: "3000",
    endDay: "",
    pickupFrom: "",
    pickupUntil: "",
  });
  expect(fieldsOfPlan({ ...cancelled, upfront: { kind: "full", amount: 15_000, fees: 0 } }).deposit).toBe("");
});

test("an older plan's prices for fewer buyers than its minimum aren't taken up: nobody could pay them (ADR-085)", () => {
  const [, ...lower] = cancelled.tiers;
  const older = { ...cancelled, tiers: [{ from: 1, price: 15_000 }, ...lower] };
  const rows = (minimum: number) => fieldsOfPlan({ ...older, minimum }).rows;
  expect(rows(10)).toEqual([
    { from: "", price: "13500" },
    { from: "20", price: "12000" },
    { from: "30", price: "10000" },
  ]);
  // Its second price starts above the minimum: the first is still the one from there.
  expect(rows(9)[0]).toEqual({ from: "", price: "15000" });
  expect(rows(9)).toHaveLength(4);
  // The form has two prices at least: the one that's missing is there to type.
  expect(rows(30)).toEqual([
    { from: "", price: "10000" },
    { from: "", price: "" },
  ]);
});
